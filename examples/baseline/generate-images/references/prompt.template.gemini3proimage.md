# Gemini 3 Pro Image Prompt Template

Short descrition of the prompt template's purpose and how it is used. No links or references here.

## Image Context

Image context is static, auto discovered or asked user for options.

_Selected by gives an overview of the completeness of the prompt template and who selected each field. [ Template / AI / Human / Todo /NA]_

| Field                | Value                                                                                                                            | Selected by |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| TYPE OF IMAGE        | [logo / icon / illustration / photo / 3D render / diagram / cover / card / banner]                                               | Todo        |
| SUBJECT              | Describe the main subject of the image.                                                                                          | Todo        |
| SCENE                | Describe the subjects surrounding environment.                                                                                   | Todo        |
| ACTION               | Describe what the subject is doing.                                                                                              | Todo        |
| COMPOSITION          | [single hero subject / subject in scene / dual subject / group / grid or pattern]                                                | Todo        |
| Framing              | [close-up / medium shot / wide shot]                                                                                             | Todo        |
| Camera angle         | [eye-level / low angle / overhead / isometric]                                                                                   | Todo        |
| Subject placement    | [centered / rule of thirds / left-aligned]                                                                                       | Todo        |
| Depth of field       | [shallow / deep]                                                                                                                 | Todo        |
| Aspect ratio         | [1:1 / 4:5 / 16:9 / 9:16]                                                                                                        | Todo        |
| VISUAL STYLE         | [Photorealistic / editorial / cinematic / watercolor / 3D render / flat vector]                                                  | Todo        |
| LIGHTING             | [Lighting direction / time of day / contrast / atmosphere]                                                                       | Todo        |
| COLOR                | Color pallette                                                                                                                   | Todo        |
| MATERIALS            | [matte / glossy / metallic / frosted glass / fabric / wood / stone / plastic / liquid]                                           | Todo        |
| DETAILS              | [surface texture / edge highlights / props / small identifying marks / wear & grime / none]                                      | Todo        |
| TEXT IN THE IMAGE    | [none / "&lt;exact text to display&gt;"]                                                                                         | Todo        |
| FONT CHARACTERISTICS | Geist Normal for text, Geist Mono for code · [thin / regular / bold] · [uppercase / title case]                                  | Template    |
| PLACEMENT            | [top / centered / bottom / lower-third / corner / along a shape]                                                                 | Todo        |
| CONSTRAINTS          | [preserve anatomy &amp; proportions / uncluttered composition / no added text or logos / single subject / project-specific rule] | Todo        |
| OUTPUT               | [1K / 2K / 4K]                                                                                                                   | Todo        |

## Image Input

**List every reference image explicitly — one row per image, in the exact order it is passed as
`--image` (row 1 = first `--image`).** Never collapse several images into one "remaining images" row;
if two images share the same role, still give each its own row so it maps 1:1 to a REFERENCE IMAGES
block below and to a positional `--image` arg. Add as many `IMAGE_INPUT_<n>` rows as there are images;
leave the whole section out for a text-only image.

| IMAGE_INPUT   | IMAGE_INPUT_<IDX>_URL              | IMAGE_INPUT_<IDX>_ROLE                          | IMAGE_INPUT_<IDX>_USE            | IMAGE_INPUT_<IDX>_IGNORE | IMAGE_INPUT_<IDX>_PRESERVE |
| ------------- | ---------------------------------- | ----------------------------------------------- | -------------------------------- | ------------------------ | -------------------------- |
| IMAGE_INPUT_1 | [URL of the first image]           | [character / detail / background / full / ??? ] | [person / object / scene / ??? ] | [ignore / NA]            | [preserve / NA]            |
| IMAGE_INPUT_2 | [URL of the second image, if any]  | [role]                                          | [use]                            | [ignore / NA]            | [preserve / NA]            |
| …             | [add one row per additional image] |                                                 |                                  |                          |                            |

## Prompt template

```markdown
Create a [TYPE OF IMAGE] featuring [SUBJECT].

SCENE AND ACTION:
[SCENE]
[ACTION]

COMPOSITION:

- Framing: [FRAMING]
- Camera angle: [CAMERA_ANGLE]
- Subject placement: [SUBJECT_PLACEMENT]
- Depth of field: [DEMTH_OF_FIELD]
- Aspect ratio: [ASPECT_RATIO]

VISUAL STYLE:
[VISUAL_STYLE]

[LIGHTING AND COLOR]
[LIGHTING]
[COLOR]

MATERIALS AND DETAILS:
[MATERIALS]
[DETAILS]

TEXT IN THE IMAGE:
Display exactly:
“[TEXT_IN_IMAGE]”

Use the Geist typeface — Geist Normal for regular text and Geist Mono for any code or monospaced text — [PLACEMENT]. Keep all text correctly spelled, highly legible and unobstructed.

Oterwise mention: Do not include any text, letters, numbers, words, signatures, captions, or typography anywhere in the image.

REFERENCE IMAGES:
[One block per IMAGE_INPUT row above, in the same order — list every image directly; do not group them.]

Image 1 — [IMAGE_INPUT_1_ROLE]

- Use: [IMAGE_INPUT_1_USE]
- Ignore: [IMAGE_INPUT_1_IGNORE]
- Preserve: [IMAGE_INPUT_1_PRESERVE]

Image 2 — [IMAGE_INPUT_2_ROLE]

- Use: [IMAGE_INPUT_2_USE]
- Ignore: [IMAGE_INPUT_2_IGNORE]
- Preserve: [IMAGE_INPUT_2_PRESERVE]

[…repeat Image 3, Image 4, … one block per reference image; delete the unused example blocks for a text-only image.]

CONSTRAINTS:

- Preserve accurate anatomy and realistic proportions.
- Keep the composition uncluttered.
- Do not add extra text, logos, watermarks or unrelated objects.
- [Add project-specific restrictions.]

PRESERVE EXACTLY:

The subject’s identity, facial features and pose
The existing camera angle and framing
The background layout
The lighting direction and shadow placement
All objects not explicitly mentioned

OUTPUT:
Produce one polished, production-ready image at [OUTPUT].
```

## Aspect ratios

The prompt text alone does not control output dimensions — a prompt that says "16:9" still comes
back as 1024×1024 unless the `--aspect-ratio` flag is also passed to `generate-images.gemini.mjs`
(it sets `generationConfig.imageConfig.aspectRatio` on the request). The API accepts only a fixed
preset list; these values are verified against the actual generation API. Pick the ratio for the
asset's placement, not the subject's shape (a single icon still wants `1:1` even if the mark is tall).

| `--aspect-ratio`                | Output size | Use for                                             |
| ------------------------------- | ----------- | --------------------------------------------------- |
| `1:1` (default — omit the flag) | 1024×1024   | Icons, logos, avatars, single-subject illustrations |
| `4:3`                           | 1184×864    | Slide-style or classic-photo compositions           |
| `3:4`                           | 864×1184    | Portrait cards                                      |
| `16:9`                          | 1344×768    | Blog covers, video thumbnails, widescreen banners   |
| `9:16`                          | 768×1344    | Social/story vertical formats                       |
| `21:9`                          | 1536×672    | Ultra-wide banners                                  |

## Brand colors

Name colors by literal hex in the prompt — the model does not know brand names, only literal
values. When a prompt needs a brand color, read the current hex fresh from
the create-deck skill's design-system reference §1 (the single source of truth) at fill
time — never type one from memory or reuse one from an earlier prompt, since a stale-but-plausible
hex produces off-brand output with no error to catch it. State backgrounds explicitly
(`"on a white background"` / `"on a transparent background"`) and add `"no text, no other elements"`
when a plain/literal result is wanted.

## Script call

Pass the Image Input rows as ordered `--image` args (first `--image` = row 1, and so on) — the
prompt's reference-image clause relies on that order. Omit for a text-only image.

```bash
set -a && source .env && set +a && \
node examples/baseline/generate-images/scripts/generate-images.gemini.mjs \
  "<prompt>" <out-dir> \
  --filename="<stem>" \
  --aspect-ratio=<ratio> \
  --image=<path> \
  --model=gemini-3-pro-image \
  --count=1
```
