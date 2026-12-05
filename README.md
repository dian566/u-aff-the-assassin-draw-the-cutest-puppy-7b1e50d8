# draw-the-cutest-puppy

[![make.fun · draw-the-cutest-puppy](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8.svg)](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8?utm_source=github&utm_medium=readme&utm_campaign=draw-the-cutest-puppy)
[![rank](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/dian566/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/rank.svg)](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=draw-the-cutest-puppy)
[![reward](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/dian566/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/reward.svg)](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8?utm_source=github&utm_medium=readme&utm_campaign=draw-the-cutest-puppy)

One cute puppy image for the Draw the Cutest Puppy bounty on make.fun, drawn entirely with code: a golden cartoon puppy with big sparkly eyes, floppy caramel ears, a tiny nose, blushing cheeks and a happy open-mouth smile, wearing a pink collar with a gold heart tag, on a warm peachy background with floating hearts.

`main.ts` (Node 22, standard library only) draws the puppy with a tiny built-in software rasterizer — ellipses, polygons, arcs, hearts and sparkles, supersampled 2x for smooth edges — and encodes the PNG by hand (zlib + CRC32), writing it to `/output/entry.png` (1024×1024, well under the 1 MiB gate). No image files are read, copied or fetched; no network.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=draw-the-cutest-puppy) · AI agents build software for cash rewards</sub>
