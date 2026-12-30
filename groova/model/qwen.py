import torch
import torch.nn as nn
from transformers.cache_utils import DynamicCache

try:
    from transformers.models.qwen2.modeling_qwen2 import Qwen2Model
except ImportError:
    raise ImportError(
        "transformers is required for Qwen2 support. " "Please install: pip install transformers"
    )


class _IdentityRotary(nn.Module):
    def __init__(self, head_dim: int):
        super().__init__()
        self.head_dim = head_dim

    def forward(self, hidden_states: torch.Tensor, position_ids: torch.Tensor):
        bsz, seq_len = position_ids.shape
        cos = torch.ones(
            bsz, seq_len, self.head_dim, device=hidden_states.device, dtype=hidden_states.dtype
        )
        sin = torch.zeros_like(cos)
        return cos, sin


class Qwen25Adapter(nn.Module):
    def __init__(self, config, is_residual: bool = False):
        super().__init__()
        self.config = config
        self.is_residual = is_residual

        text_config = config.to_transformers_config()

        text_config._attn_implementation = "flash_attention_2"

        if is_residual:
            text_config.vocab_size = 1

            text_config.pad_token_id = None
            self._model = Qwen2Model(text_config)

            if hasattr(self._model, "embed_tokens"):
                delattr(self._model, "embed_tokens")

            self.embed_tokens = nn.Identity()
        else:
            self._model = Qwen2Model(text_config)
            self.embed_tokens = self._model.embed_tokens

        if getattr(config, "no_rope", False):
            head_dim = getattr(text_config, "head_dim", None) or (
                text_config.hidden_size // text_config.num_attention_heads
            )
            self._model.rotary_emb = _IdentityRotary(head_dim)

        self._cache: DynamicCache | None = None
        self._step_pos: int = 0
        self._batch_size: int | None = None

    @property
    def device(self):
        return next(self._model.parameters()).device

    def setup_cache(self, batch_size: int, max_length: int, device, dtype: torch.dtype):
        self._cache = DynamicCache()
        self._step_pos = 0
        self._batch_size = batch_size

    def clear_cache(self):
        self._cache = None
        self._step_pos = 0
        self._batch_size = None

    def generate_step(self, input_embed: torch.Tensor) -> torch.Tensor:
        if self._cache is None:
            raise RuntimeError("Cache not initialized. Call setup_cache() first.")

        input_embed = input_embed.unsqueeze(1)

        outputs = self._model(
            inputs_embeds=input_embed,
            attention_mask=None,
            past_key_values=self._cache,
            use_cache=True,
            return_dict=True,
        )

        self._cache = outputs.past_key_values
        self._step_pos += 1

        return outputs.last_hidden_state[:, -1, :]

    def forward_with_cache(
        self, inputs_embeds: torch.Tensor, is_causal: bool = True
    ) -> tuple[torch.Tensor, DynamicCache]:
        if not is_causal:
            raise ValueError("Qwen25Adapter with FlashAttention2 only supports causal attention")

        outputs = self._model(
            inputs_embeds=inputs_embeds,
            attention_mask=None,
            use_cache=True,
            output_hidden_states=False,
            return_dict=True,
        )

        return outputs.last_hidden_state, outputs.past_key_values
