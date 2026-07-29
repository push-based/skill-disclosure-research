# Mode: restyle (image → image)

Use this whenever exact
silhouette/logo fidelity matters and a text description alone would invent the wrong shape.

## Run

```bash
node examples/generate-images/scripts/generate-images.gemini.mjs "<prompt>" [outDir] --image=<path> [--model=<model>] [--count=1] [--filename=<stem>] [--aspect-ratio=<ratio>]
```

- **Prompt the shape, not just the style.** Say explicitly in the PRESERVE EXACTLY section of
  [prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md): "do not change the
  outline, proportions, or geometry of the reference image — only re-render its material.".
- **Name the new material's colors as literal hex** — the model knows no brand names.
- To restyle an **SVG logo**, rasterize it to PNG first, then pass that PNG via `--image`.
