---
name: generate-images
description: Produce an image, in one of four modes. generate (default) — new pictorial content (logos, icons, illustrations, hero/cover art) from a text prompt via the Gemini API's image-output models (gemini-3-pro-image by default), optionally in an existing named style. restyle — re-render an existing image while preserving its exact shape (image→image via a reference input). create-prompt — author a reusable specialized prompt template for a recurring content-type/placement (e.g. a workshop cover). create-style — turn a set of example images into a new reusable named style. Trigger on "generate an image", "create a logo/icon/illustration/cover", "restyle/re-render this image", "keep this exact shape", "make a style out of these images", "use the [X] style", or "make a reusable prompt for [workshop covers/blog cards/...]" — as opposed to exporting/rendering existing content (see export-slide-images for that).
---

# Generate Images

> Baseline demo copy for evaluating and researching the lint engine. It isn't a supported skill.

Produces an image in one of four modes. They generate via the Gemini API
(`generativelanguage.googleapis.com`, a dedicated image-output model — not the separate Imagen
`:predict` API), driven by [scripts/generate-images.gemini.mjs](scripts/generate-images.gemini.mjs);
it accepts one or more `--image` reference inputs and an `--aspect-ratio` flag (the prompt text alone
does **not** control output size).

## Modes

Pick a mode, then follow its detail file — each mode's full workflow lives in `references/mode.<name>.md`.

| Mode                   | Use when                                                                                                                                                                                                                                                                          | Path                       | Detail                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------- |
| **generate** (default) | Producing one or more images from a text prompt — picking a reusable building block (a prompt template, a subject, a style) or none, filling its prompt table, and **confirming that table with the user** (see below) before generating. It's the core mode; the others feed it. | Gemini API (probabilistic) | [references/mode.generate.md](references/mode.generate.md)           |
| **restyle**            | Re-rendering an **existing** image while keeping its exact shape/geometry — the shape-fidelity path (a reference image seeds the run).                                                                                                                                            | Gemini API + `--image`     | [references/mode.restyle.md](references/mode.restyle.md)             |
| **create-prompt**      | A content-type/placement recurs (workshop cover, blog cover, …) and its prompt should be a reusable, specialized template in its own `references/prompt-<name>/` folder rather than rebuilt each time.                                                                            | authoring (no image call)  | [references/mode.create-prompt.md](references/mode.create-prompt.md) |
| **create-style**       | The user hands over a set of example images and wants them captured as a new, reusable named style.                                                                                                                                                                               | authoring (no image call)  | _(detail doc being reworked in the current restructure)_             |

## Reusable building blocks

Everything under `references/` is a reusable input to **generate**, each answering a different question:

| Kind                  | Answers                                                          | Lives in                         | Authored by          |
| --------------------- | ---------------------------------------------------------------- | -------------------------------- | -------------------- |
| **Prompt template**   | _What recurring image are we making?_ (content-type + placement) | `references/prompt-<slug>/`      | create-prompt        |
| **Subject / element** | _Who / what is in the image, kept identical every time?_         | `references/image-elements/`     | ad-hoc (no mode yet) |
| **Style**             | _How does it look?_ (medium, material, lighting, palette)        | `references/image-style-<name>/` | create-style         |

The generic foundation every specialized prompt is copied from is
[references/prompt.template.gemini3proimage.md](references/prompt.template.gemini3proimage.md) — the
field table (SUBJECT, SCENE, COMPOSITION, …), the ordered Image Input rows, the aspect-ratio table,
and the brand-color rule. Fill it directly for a one-off, or specialize it with **create-prompt**.

## The confirmation gate

**generate** mode has one hard gate: fill the chosen template's **Image Context** field table (TYPE ·
SUBJECT · SCENE · COMPOSITION · STYLE · …), then **show that filled table to the user and get an
explicit yes before assembling the prompt string and calling Gemini.** The table's `Selected by`
column surfaces what is pinned by the template, what the AI guessed, and what is still `Todo`, so a
wrong subject/style/composition is caught in a table row — not after burning an image call. See
[references/mode.generate.md](references/mode.generate.md) § 4.5.

## Prerequisites

- **generate / restyle / create-\*** — Node.js 18+ (uses global `fetch`); `GEMINI_API_KEY` in the
  environment (see [references/get-key.md](references/get-key.md)), sourced with
  `set -a && source .env && set +a` before running the script; and **billing enabled** on the key's
  Google Cloud project — image models have **zero** free-tier quota (every call 429s with
  `RESOURCE_EXHAUSTED` until billing is linked, even though the same key works for free-tier text
  models).

## Troubleshooting

Gemini modes (**generate / restyle / create-\***):

| Symptom                                                            | Fix                                                                                                                                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Missing required env var GEMINI_API_KEY`                          | `.env` wasn't sourced into the shell — run with `set -a && source .env && set +a &&` prefixed.                                                                                                               |
| `generateContent failed: 429 ... RESOURCE_EXHAUSTED ... free_tier` | Billing isn't enabled on the key's Cloud project. Link a billing account (see [references/get-key.md](references/get-key.md)), then retry — no separate quota request needed.                                |
| `generateContent failed: 400 API_KEY_INVALID`                      | Key was mistyped or revoked — recreate it per [references/get-key.md](references/get-key.md).                                                                                                                |
| `No image in response — model returned text instead: ...`          | The model declined or asked a clarifying question instead of generating (e.g. an ambiguous or policy-adjacent prompt). Rephrase the prompt; the model's actual text is included in the error to explain why. |
| Output ignores the requested aspect ratio (comes back 1024×1024)   | Pass `--aspect-ratio=<ratio>` — the prompt text alone doesn't set dimensions; only the flag does.                                                                                                            |
