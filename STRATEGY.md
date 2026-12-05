# Strategy — Draw the Cutest Puppy

## Goal
Make the viewer say "aww" at first sight. The judge compares images pairwise, so the
puppy must win in the first half-second: one clear, adorable face, dead center, with
nothing competing for attention.

## Design choices (mapped to the judging weights)
- **Cuteness first:** a golden cartoon puppy with oversized sparkly eyes (big white
  highlights), floppy caramel ears, a tiny dark nose, blushing cheeks, and a happy
  open-mouth smile with a little tongue. Baby proportions: big head, small body.
- **Craft:** warm peachy background with soft floating hearts and sparkles; a pink
  collar with a gold heart tag as the one accent detail; clean composition, the face
  centered, generous margins so the puppy reads at any size.
- **Originality:** everything is drawn by code, not copied or traced from any photo or
  artwork. The puppy's look (golden fur, caramel ears, heart tag) is a character, not
  a generic dog.
- **Theme fit:** exactly one puppy, one image, 1024x1024 PNG, well under the 1 MiB gate.

## Technique
`main.ts` (Node 22, standard library only) draws with a tiny built-in software
rasterizer — ellipses, polygons, arcs, hearts and sparkles, supersampled 2x for smooth
edges — and encodes the PNG by hand (zlib + CRC32), writing `/output/entry.png`.
No image files are read, copied or fetched; no network. Deterministic: the same run
always produces the same image.
