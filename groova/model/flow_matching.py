"""Flow matching with history conditioning and adaptive projected guidance."""

import torch

from ..config import CfmConfig
from .flow_head import FlowHead


class MomentumBuffer:
    def __init__(self, momentum: float):
        self.momentum = momentum
        self.running_average: "torch.Tensor | float" = 0.0

    def update(self, update_value: torch.Tensor) -> None:
        self.running_average = update_value + self.momentum * self.running_average


class ConditionalFlowMatching(torch.nn.Module):
    def __init__(
        self,
        in_channels: int,
        cfm_params: CfmConfig,
        estimator: FlowHead,
        mean_mode: bool = False,
    ):
        super().__init__()

        self.in_channels = in_channels
        self.mean_mode = mean_mode

        self.estimator = estimator

        self.history_noise_enabled = cfm_params.history_noise_enabled
        self.history_noise_amax = cfm_params.history_noise_amax
        for name in ("mean", "std"):
            values = torch.tensor(getattr(cfm_params, f"history_noise_{name}"), dtype=torch.float32)
            if values.numel() not in (1, in_channels) or not torch.isfinite(values).all():
                raise ValueError(
                    f"history_noise_{name} must contain 1 or {in_channels} finite values"
                )
            if name == "std" and not (values > 0).all():
                raise ValueError("history_noise_std must be strictly positive")
            self.register_buffer(f"history_noise_{name}", values.view(1, -1, 1), persistent=False)

    def history_condition(self, cond, t, noise, cond_mask=None):
        """Apply the checkpoint noise schedule to valid history frames."""
        if not self.history_noise_enabled:
            return cond
        original_dtype = cond.dtype
        mean = self.history_noise_mean.float()
        std = self.history_noise_std.float()
        a = self.history_noise_amax * t.float().reshape(-1, 1, 1).clamp(0, 1)
        # Apply the noise schedule in latent space, leaving history unchanged at t=0.
        noisy = cond.float() + ((1 - a.square()).sqrt() - 1) * (cond.float() - mean)
        noisy = noisy + a * std * noise.float()
        if cond_mask is None:
            # Without an explicit mask, treat all-zero frames as padding.
            cond_mask = cond.ne(0).any(dim=1, keepdim=True)
        noisy = torch.where(cond_mask.bool(), noisy, torch.zeros_like(noisy))
        active_range = getattr(self.estimator, "cond_active_range", ())
        if active_range:
            channels = torch.arange(self.in_channels, device=cond.device)
            active = (channels >= active_range[0]) & (channels < active_range[1])
            noisy = noisy * active.view(1, -1, 1)
        return noisy.to(original_dtype)

    # Inference
    @torch.inference_mode()
    def forward(
        self,
        mu: torch.Tensor,
        n_timesteps: int,
        patch_size: int,
        cond: torch.Tensor,
        temperature: float = 1.0,
        cfg_value: float = 1.0,
        sway_sampling_coef: float = 1.0,
        use_cfg_zero_star: bool = True,
        apg_switch_ratio: float = 1.0,
        apg_cfg_value: "float | None" = None,
        apg_eta: float = 0.0,
        apg_momentum: float = -0.5,
        apg_norm_threshold: float = 0.0,
        cond_mask: torch.Tensor | None = None,
    ):
        b, _ = mu.shape
        t = patch_size
        z = torch.randn((b, self.in_channels, t), device=mu.device, dtype=mu.dtype) * temperature

        t_span = torch.linspace(1, 0, n_timesteps + 1, device=mu.device, dtype=mu.dtype)
        t_span = t_span + sway_sampling_coef * (torch.cos(torch.pi / 2 * t_span) - 1 + t_span)

        return self.solve_euler(
            x=z,
            t_span=t_span,
            mu=mu,
            cond=cond,
            cfg_value=cfg_value,
            use_cfg_zero_star=use_cfg_zero_star,
            apg_switch_ratio=apg_switch_ratio,
            apg_cfg_value=apg_cfg_value,
            apg_eta=apg_eta,
            apg_momentum=apg_momentum,
            apg_norm_threshold=apg_norm_threshold,
            cond_mask=cond_mask,
        )

    def optimized_scale(self, positive_flat: torch.Tensor, negative_flat: torch.Tensor):
        dot_product = torch.sum(positive_flat * negative_flat, dim=1, keepdim=True)
        squared_norm = torch.sum(negative_flat**2, dim=1, keepdim=True) + 1e-8
        st_star = dot_product / squared_norm
        return st_star

    @staticmethod
    def apg_guidance(
        pred_cond: torch.Tensor,
        pred_uncond: torch.Tensor,
        guidance_scale: float,
        momentum_buffer: "MomentumBuffer | None" = None,
        eta: float = 0.0,
        norm_threshold: float = 0.0,
    ) -> torch.Tensor:
        dims = tuple(range(1, pred_cond.dim()))

        diff = pred_cond - pred_uncond
        if momentum_buffer is not None:
            momentum_buffer.update(diff)
            diff = momentum_buffer.running_average
        if norm_threshold > 0.0:
            diff_norm = diff.norm(p=2, dim=dims, keepdim=True)
            diff = diff * torch.clamp(norm_threshold / (diff_norm + 1e-8), max=1.0)

        guidance = diff.float()
        cond_direction = pred_cond.float()
        cond_direction = cond_direction / (cond_direction.norm(p=2, dim=dims, keepdim=True) + 1e-8)
        guidance_parallel = (guidance * cond_direction).sum(dim=dims, keepdim=True) * cond_direction
        guidance_orthogonal = guidance - guidance_parallel

        update = (guidance_orthogonal + eta * guidance_parallel).to(pred_cond.dtype)
        return pred_cond + (guidance_scale - 1.0) * update

    def solve_euler(
        self,
        x: torch.Tensor,
        t_span: torch.Tensor,
        mu: torch.Tensor,
        cond: torch.Tensor,
        cfg_value: float = 1.0,
        use_cfg_zero_star: bool = True,
        apg_switch_ratio: float = 1.0,
        apg_cfg_value: "float | None" = None,
        apg_eta: float = 0.0,
        apg_momentum: float = -0.5,
        apg_norm_threshold: float = 0.0,
        cond_mask: torch.Tensor | None = None,
    ):
        t, _, dt = t_span[0], t_span[-1], t_span[0] - t_span[1]

        total_steps = len(t_span) - 1
        if apg_switch_ratio >= 1.0:
            last_cfg_step = total_steps
        else:
            last_cfg_step = max(0, int(total_steps * apg_switch_ratio))
        apg_scale = cfg_value if apg_cfg_value is None else apg_cfg_value
        momentum_buffer = MomentumBuffer(apg_momentum) if last_cfg_step < total_steps else None

        history_noise = torch.randn_like(cond) if self.history_noise_enabled else None
        zero_init_steps = max(1, int(len(t_span) * 0.04))
        for step in range(1, len(t_span)):
            if use_cfg_zero_star and step <= zero_init_steps:
                dphi_dt = torch.zeros_like(x)
            else:
                # Evaluate the conditional and unconditional branches in one batch.
                b = x.size(0)
                x_in = torch.zeros(
                    [2 * b, self.in_channels, x.size(2)], device=x.device, dtype=x.dtype
                )
                mu_in = torch.zeros([2 * b, mu.size(1)], device=x.device, dtype=x.dtype)
                t_in = torch.zeros([2 * b], device=x.device, dtype=x.dtype)
                dt_in = torch.zeros([2 * b], device=x.device, dtype=x.dtype)
                cond_in = torch.zeros(
                    [2 * b, self.in_channels, cond.size(2)], device=x.device, dtype=x.dtype
                )
                x_in[:b], x_in[b:] = x, x
                mu_in[:b] = mu
                t_in[:b], t_in[b:] = t.unsqueeze(0), t.unsqueeze(0)
                dt_in[:b], dt_in[b:] = dt.unsqueeze(0), dt.unsqueeze(0)
                # Only mean-velocity prediction uses the integration step size.
                if not self.mean_mode:
                    dt_in = torch.zeros_like(dt_in)
                cond_t = self.history_condition(cond, t, history_noise, cond_mask)
                cond_in[:b], cond_in[b:] = cond_t, cond_t

                pred_both = self.estimator(x_in, mu_in, t_in, cond_in, dt_in)
                pred_cond, pred_uncond = torch.split(pred_both, [b, b], dim=0)

                if step > last_cfg_step:
                    dphi_dt = self.apg_guidance(
                        pred_cond,
                        pred_uncond,
                        guidance_scale=apg_scale,
                        momentum_buffer=momentum_buffer,
                        eta=apg_eta,
                        norm_threshold=apg_norm_threshold,
                    )
                else:
                    if use_cfg_zero_star:
                        st_star = self.optimized_scale(
                            pred_cond.view(b, -1), pred_uncond.view(b, -1)
                        )
                        st_star = st_star.view(b, *([1] * (pred_cond.dim() - 1)))
                    else:
                        st_star = 1.0
                    dphi_dt = pred_uncond * st_star + cfg_value * (
                        pred_cond - pred_uncond * st_star
                    )

            x = x - dt * dphi_dt
            t = t - dt
            if step < len(t_span) - 1:
                dt = t - t_span[step + 1]

        return x
