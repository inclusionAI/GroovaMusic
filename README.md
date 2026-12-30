# GroovaMusic

An end-to-end music generation agent built around a stable autoregressive text-to-music model with continuous representations.

## Listening demo

The static site in [docs](docs/) includes the project abstract, evaluation results and 79 recordings.

| Collection | Recordings |
| --- | ---: |
| Featured songs | 8 |
| Music for different settings | 7 |
| Instrument control | 7 |
| Melody-preserving style transfer | 6 |
| Lyric editing | 3 |
| Model comparison across six songs and eight models | 48 |

### Preview locally

Open `docs/index.html` in a browser after cloning the repository. The page loads its assets from relative paths and does not require a build or a network connection.

To use a local server instead, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` in the repository root and open [localhost](http://127.0.0.1:8000/).

The page requests audio only when you choose a track. All 79 original recordings are included. Six additional AAC files provide playback for browsers that cannot decode Opus in an MP4 container.

### Site files

- `docs/index.html` contains the project overview and listening sections.
- `docs/assets/` contains the styles, scripts, catalog, waveforms and figures.
- `docs/audio/` contains the tracks and compatibility files.

The site is ready to serve from the `docs/` directory at a project subpath. Pushing the files does not enable hosting.
