# 🎵 GroovaMusic: An End-to-End Music Generation Agent Built Around a Stable Autoregressive Model with Continuous Representations

<!-- Link the badges when the public URLs are available.
Hugging Face   https://huggingface.co/REPLACE_WITH_MODEL_ID
Report         https://arxiv.org/abs/REPLACE_WITH_REPORT_ID
Web Demo       REPLACE_WITH_DEMO_URL
-->

[![Hugging Face model](https://img.shields.io/badge/%F0%9F%A4%97%20Hugging%20Face-Model-FFD21E)](#producer-checkpoint)
[![Technical report](https://img.shields.io/badge/Technical%20Report-Citation-b31b1b)](#technical-report)
![Web demo coming soon](https://img.shields.io/badge/Web%20Demo-Coming%20soon-2ea44f)

## 🎧 Overview

GroovaMusic is an end-to-end music generation agent that turns user intent into
coherent, long-form songs. The complete system combines musical planning with
a learned music Producer that realizes musical conditions as high-fidelity
audio.

We release the inference code and pretrained weights for **Producer**, the
autoregressive model that turns a style prompt and lyrics into a complete
48 kHz stereo song.

[![GroovaMusic compared with other music generation systems on objective metrics (left) and subjective ratings (right)](./assets/groova.png)](./assets/groova.pdf)

## 🚀 Quick Start

### 📦 Installation

Use a CUDA-enabled NVIDIA GPU with PyTorch 2.9.1 and a matching FlashAttention 2
build. For optional SGLang support, uncomment both SGLang packages in
[requirements.txt](./requirements.txt) before installing.

```bash
python -m pip install -r requirements.txt
```

<a id="producer-checkpoint"></a>

### 📥 Model Checkpoints

The Producer checkpoint will be available on Hugging Face. Set `MODEL_DIR`
to the parent directory of `groova/` and `msvae/`.

```text
checkpoint/
|-- groova/
|   |-- config.json
|   |-- model.safetensors
|   |-- tokenizer.json
|   `-- tokenizer_config.json
`-- msvae/
    |-- bigvgan_v2_48khz_25hz_base_vae64.json
    `-- model.safetensors
```

### 🎙️ Music Generation

Run the included [example](./examples/example.json) to generate a Mandarin
folk ballad. The command saves a single 48 kHz stereo WAV file at
`outputs/demo/song.wav`.

```bash
export MODEL_DIR=/path/to/checkpoint
python infer.py --model-dir "$MODEL_DIR" --output-dir outputs/demo
```

| Argument | Default | Description |
| --- | --- | --- |
| `--model-dir` | Required | Path to the checkpoint directory. |
| `--input` | `examples/example.json` | JSON file with `style_prompt` and `lyrics` strings. |
| `--output-dir` | `outputs` | Directory where the command writes `song.wav`. |
| `--backend` | `native` | Use native PyTorch or select SGLang with `--backend sglang`. |
| `--cot` | Off | Generate an internal ABC score before synthesizing audio. |
| `--streaming` | Off | Decode audio in chunks and append each chunk to the same WAV file. |

## 🏗️ Model Architecture

In the full GroovaMusic agent, Composer prepares the style prompt and
structured lyrics for Producer. With this release, you supply both directly.

![GroovaMusic workflow on the left and the Producer architecture on the right](./assets/architecture.png)

- **Stable autoregressive generation.** Producer generates one acoustic patch
  at a time. It encodes each new patch and feeds it back to the language model
  to guide the next step.
- **Continuous acoustic representations.** The flow matching head uses the
  language model state and recent acoustic patches to predict the next patch.
  The MSVAE decoder turns these continuous representations into stereo audio.
- **Optional symbolic planning.** With `--cot`, Producer first writes a score
  in ABC notation. The score guides generation alongside the style prompt and
  lyrics, giving the model a musical plan for the whole song.

## 🙏 Acknowledgements

We thank the teams behind [VoxCPM](https://github.com/OpenBMB/VoxCPM),
[Qwen2](https://github.com/QwenLM/Qwen2), and
[Transformers](https://github.com/huggingface/transformers).
The waveform decoder builds on [BigVGAN](https://github.com/NVIDIA/BigVGAN)
and [HiFi-GAN](https://github.com/jik876/hifi-gan).

## 📑 License

The [GroovaMusic Academic Research License](./LICENSE.txt) permits
**non-commercial academic research only**. Commercial use and production
deployment are prohibited. Part II of the license lists third-party components
and their respective terms.

<a id="technical-report"></a>

## 📚 Citation

If you use Producer in your research, please cite the GroovaMusic technical
report. The full citation will be available here when the report is published.

<!-- Replace the placeholders and uncomment the BibTeX entry before release.
```bibtex
@misc{groovamusic2026,
  title  = {GroovaMusic: An End-to-End Music Generation Agent Built Around a Stable Autoregressive Model with Continuous Representations},
  author = {REPLACE_WITH_AUTHORS},
  year   = {2026},
  url    = {REPLACE_WITH_REPORT_URL}
}
```
-->
