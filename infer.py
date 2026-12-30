"""Generate one track from a JSON prompt."""

import argparse
import json
import time
import wave
from contextlib import closing
from pathlib import Path

from groova import GroovaMusic, Msvae


def parse_args():
    parser = argparse.ArgumentParser(description="GroovaMusic Generation")
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument(
        "--input", type=Path, default=Path(__file__).parent / "examples/example.json"
    )
    parser.add_argument("--output-dir", type=Path, default=Path("outputs"))
    parser.add_argument(
        "--backend",
        choices=["native", "sglang"],
        help="LM backend (default: native, overridable with MUSIC_BACKEND)",
    )
    parser.add_argument(
        "--streaming",
        action="store_true",
        help="Decode and append audio chunks as they are generated",
    )
    parser.add_argument("--cot", action="store_true", help="Generate an ABC score before audio")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()

    input_path = args.input
    output_dir = args.output_dir
    model_dir = args.model_dir
    prompt = json.loads(input_path.read_text(encoding="utf-8"))
    if not isinstance(prompt, dict) or not all(
        isinstance(prompt.get(key), str) for key in ("style_prompt", "lyrics")
    ):
        raise ValueError("Input must be a JSON object with style_prompt and lyrics strings")

    style_prompt = prompt["style_prompt"]
    lyrics = prompt["lyrics"]

    output_dir.mkdir(parents=True, exist_ok=True)
    song_path = output_dir / "song.wav"

    model = GroovaMusic(model_dir, backend=args.backend)
    generation_options = {
        "style_prompt": style_prompt,
        "lyrics": lyrics,
        "cot": args.cot,
    }
    if args.streaming:
        stream = model.generate_stream(**generation_options)
        with closing(stream), wave.open(str(song_path), "wb") as wav:
            wav.setparams((Msvae.channels, 2, Msvae.sample_rate, 0, "NONE", "not compressed"))
            for index, (waveform, final) in enumerate(stream):
                chunk = Msvae(Msvae.encode(waveform, normalize=False), index, final)
                wav.writeframes(chunk.pcm)
                print(f"Decoded chunk {chunk.index + 1} ({chunk.duration:.2f} s)", flush=True)
    else:
        started_at = time.perf_counter()
        waveform = model.generate(**generation_options)
        elapsed_seconds = time.perf_counter() - started_at
        print(f"Full-song generation took {elapsed_seconds:.2f} seconds", flush=True)
        Msvae(Msvae.encode(waveform, normalize=True)).save(song_path)

    print(f"Saved {song_path}")
