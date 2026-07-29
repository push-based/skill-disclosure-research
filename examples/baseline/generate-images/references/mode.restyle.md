# Mode: restyle (image → image)

Re-render an **existing image** while preserving its shape/geometry — the shape-fidelity path. Same
script and Gemini model as `mode.generate.md`; the difference is a `--image` reference input that the
model treats as an edit/reference target rather than generating from scratch. Use this whenever exact
silhouette/logo fidelity matters and a text description alone would invent the wrong shape.

## Run

```bash
set -a && source .env && set +a && \
node examples/baseline/generate-images/scripts/generate-images.gemini.mjs "<prompt>" [outDir] --image=<path> [--model=<model>] [--count=1] [--filename=<stem>] [--aspect-ratio=<ratio>]
```

- `--image` — path to a local `.png`/`.jpg`/`.jpeg`/`.webp` sent alongside the prompt as an image
  input. Everything else works exactly as in `mode.generate.md` (see it for `--model`, `--count`,
  `--filename`, `--aspect-ratio`, and the verified error paths).
- **Prompt the shape, not just the style.** Say explicitly "do not change the outline, proportions,
  or geometry of the reference image — only re-render its material." Without that clause the model
  drifts off the source shape.
- To restyle an **SVG logo**, rasterize it to PNG first, then pass that PNG via `--image`.

## Why it exists — verified

```
$ node ...generate-images.gemini.mjs "Restyle this exact logo shape into a hyper-realistic, glowing glassmorphism 3D object — do not change the outline, proportions, or geometry of the shape in the reference image at all, only re-render its material. ..." ./out --filename="gemini-cover-shaped" --image=./google-gemini-ref.png
1/1 -> .../out/gemini-cover-shaped.png (1346352 bytes, image/png)
```

Opened and confirmed: the exact symmetric 4-point sparkle silhouette from the reference PNG, rendered
as a glowing purple frosted-glass object. A prior **text-only** attempt at the same style (just
describing "the Google Gemini AI app icon shape" in prose) produced a plausible-looking but **wrong**
asymmetric star instead — this is the failure `--image` fixes.

The same holds for brand logos: rasterizing an SVG logo to PNG and passing it via `--image` with a
"do not change the outline/proportions, only re-render its material" prompt reproduced the exact
silhouette, where the text-only prompt invented a different (wrong) shape. See
[image-style-glass.md](image-style-glass.md) for the glass style this pairs with.

## How it works

Identical to `mode.generate.md`, except the request's parts array is
`[{"inlineData":{...}}, {"text":"<prompt>"}]` — the leading `inlineData` part is the base64-encoded
reference image, and the model treats it as an edit/reference target rather than generating from
scratch. Response handling, `--count`, aspect-ratio, and 429 backoff are the same.
