"""CPU regression tests for loading a small synthetic Groova checkpoint."""

import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import torch
from safetensors.torch import save_file
from tokenizers import Tokenizer, models
from torch import nn

from groova.config import GroovaConfig
from groova.model.groova import GroovaModel, _SkipRandomInit


class LoadingTest(unittest.TestCase):
    def test_thread_local_and_exception_safe(self):
        def fill():
            weight = nn.Parameter(torch.zeros(8))
            nn.init.uniform_(weight, 1, 2)
            return weight.min().item()

        with ThreadPoolExecutor(max_workers=1) as pool:
            with self.assertRaisesRegex(RuntimeError, "construction failed"):
                with _SkipRandomInit():
                    self.assertEqual(fill(), 0)
                    self.assertGreaterEqual(pool.submit(fill).result(), 1)
                    self.assertGreaterEqual(nn.init.uniform_(torch.zeros(1), 1, 2).item(), 1)
                    raise RuntimeError("construction failed")
        self.assertGreaterEqual(fill(), 1)

    def test_strict_checkpoint_and_nonpersistent_buffers(self):
        block = dict(hidden_dim=32, ffn_dim=64, num_heads=2, num_layers=1)
        config = GroovaConfig(
            lm_config=dict(
                vocab_size=32,
                hidden_size=32,
                intermediate_size=64,
                num_hidden_layers=1,
                num_attention_heads=2,
                num_key_value_heads=1,
                pad_token_id=0,
                eos_token_id=1,
            ),
            max_length=32,
            residual_lm_num_layers=1,
            encoder_config=block,
            dit_config=dict(**block, cfm_config={}),
        )
        ids = dict(
            lyrics_start_token=2,
            lyrics_end_token=3,
            audio_start_token=4,
            style_start_token=5,
            style_end_token=6,
        )
        reference = GroovaModel(config, None, None, ids, "cpu")
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "groova"
            path.mkdir()
            (path / "config.json").write_text(config.model_dump_json())
            (path / "tokenizer_config.json").write_text(json.dumps({"groova_special_tokens": ids}))
            Tokenizer(models.WordLevel({"a": 0})).save(str(path / "tokenizer.json"))
            state = reference.state_dict()
            save_file(state, path / "model.safetensors")
            with (
                patch("groova.model.groova.MsvaeDecoder", return_value=nn.Identity()),
                patch("torch.compile", side_effect=lambda module, **kw: module),
            ):
                random_fill = AssertionError("random init ran")
                # Fail if a random fill runs, or if weights are copied into placeholders.
                with (
                    patch.object(torch.Tensor, "uniform_", side_effect=random_fill),
                    patch.object(torch.Tensor, "normal_", side_effect=random_fill),
                    patch.object(
                        GroovaModel,
                        "load_state_dict",
                        autospec=True,
                        side_effect=GroovaModel.load_state_dict,
                    ) as load,
                ):
                    actual = GroovaModel.from_pretrained(root, "cpu")
                self.assertTrue(load.call_args.kwargs.get("assign"))
                del state["abc_head.weight"]
                save_file(state, path / "model.safetensors")
                with self.assertRaisesRegex(RuntimeError, "abc_head.weight"):
                    GroovaModel.from_pretrained(root, "cpu")
        reference.to(torch.bfloat16)
        for attr in ("named_parameters", "named_buffers"):
            expected = dict(getattr(reference, attr)())
            observed = dict(getattr(actual, attr)())
            self.assertEqual(expected.keys(), observed.keys())
            for name, tensor in expected.items():
                torch.testing.assert_close(observed[name], tensor, rtol=0, atol=0, msg=name)
