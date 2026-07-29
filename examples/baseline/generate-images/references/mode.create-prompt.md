# Mode: create-prompt

Authors a **specialized, reusable prompt template** for one recurring image need and saves it in its
**own folder** under `references/` as `references/prompt-<content-slug>/`. Trigger this mode when the same
kind of image will be generated again and again for a fixed content-type + placement — a workshop
card, a workshop cover, a blog cover, a case-study cover — so future runs skip rebuilding the prompt
from scratch and just fill a few blanks.

## The idea in one line

A specialized template is a **direct copy of [prompt.template.md](prompt.template.md)** — which
already holds all the _foundational_ information (what the Gemini API accepts, the style-doc → prompt
clause table, and the Context / Prompt / Reference images / Output skeleton) — that then:

- **adds the semantic information** that's constant for this content-type/placement — aspect ratio,
  size, style, placement, content type, and the default persona / message framework — filling those
  blanks in permanently;
- **narrows** what's left, so producing a complete generated prompt from it needs only a few inputs
  instead of the whole generic build;
- **excludes the specific topic content of the image** — the actual subject/mood of each individual
  picture — which stays a `[placeholder]` for the run to supply from its own context.

So: `prompt.template.md` (foundation) → copy → pin the semantics (look + format) → what remains open
is only the per-image topic. It's the prompt-side analogue of **create-style** (see
[mode.create-style.md](mode.create-style.md)): create-style captures a reusable _visual look_;
create-prompt captures a reusable _use_ with only the per-instance subject left open.

## What it produces

**Always a new folder** under `references/`, named for the content-type + placement it serves. The
template lives inside, together with any reference images that run belongs to (so a prompt and its
example assets travel as one unit):

```
references/
├── prompt.template.md                          # the generic foundation — copied, never consumed directly by a specialized run
├── prompt.template.gemini3proimage.md          # generic foundation (Gemini 3 Pro Image variant)
├── prompt-workshop-cover/
│   ├── prompt.template.gemini-3-pro.ws-cover.md
│   └── reference.workshop-cover.*.png
├── prompt-blog-cover/
│   └── prompt.template.gemini-3-pro.blog-cover.md
└── prompt-casestudy-cover/
    └── prompt.template.gemini-3-pro.casestudy-cover.md
```

- Folder: `prompt-<content-slug>/`, kebab-case, `<content-type>-<placement>` (e.g.
  `prompt-workshop-cover`, `prompt-blog-cover`, `prompt-casestudy-cover`, `prompt-workshop-card`).
- Template file inside it: `prompt.template.<model>.<content-slug>.md` (e.g.
  `prompt.template.gemini-3-pro.ws-cover.md`).
- Never save a specialized template as a loose file directly under `references/` — it always gets its
  own folder, even when it has no reference images yet.
- These are exactly the files [generate mode](mode.generate.md)'s "pick a prompt template" step globs
  (`references/prompt-*/prompt.template.*.md`). If none fits a run, that's the cue to run this mode.

## What gets pinned vs. left open

Everything the copy inherits from [prompt.template.md](prompt.template.md) stays; you fill in the
semantic constants and leave only the topic open.

| Field                                                                              | In a specialized template                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content type / Placement                                                           | **Pinned** — that's what the template is _for_ (e.g. "workshop cover / hero banner").                                                                                                                                                                                                                                                                                                                                     |
| Style                                                                              | **Pinned** — name the style doc this template always renders in; transcribe its Fixed properties / Palette / Prohibited into the Prompt clauses per [prompt.template.md](prompt.template.md)'s clause table, so only the style's _Allowed variables_ remain open.                                                                                                                                                         |
| Size / aspect ratio                                                                | **Pinned** — the placement fixes it (see [design-system.md](design-system.md) §3); state the exact `--aspect-ratio` flag.                                                                                                                                                                                                                                                                                                 |
| Target persona / Message framework                                                 | **Defaulted, overridable** — give the typical persona + framework beat for this content type; a run can refine it from real context (persona / gtm-framework inputs).                                                                                                                                                                                                                                                     |
| **Specific topic content** — SUBJECT, mood, brand-color choice, per-instance title | **Excluded / `[placeholder]`** — supplied per run; the template never bakes in the topic of one particular image.                                                                                                                                                                                                                                                                                                         |
| Reference images                                                                   | **Pinned as a pattern** (e.g. "first `--image` = the workshop's tech logo, silhouette-preserved"), with the concrete path left open. **List every image explicitly** — one Image Input row _and_ one REFERENCE IMAGES prompt block per image, in `--image` order; never collapse several into a "remaining images" grouping (see [prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md) § Image Input). |

The finished template is _runnable with minimal filling_: a run supplies only the excluded topic
content, not the style, aspect ratio, or structure.

## Steps

1. **Confirm the recurring need is real** — a content-type + placement that will recur. A genuine
   one-off doesn't need a template; just build the prompt inline per [prompt.template.md](prompt.template.md)
   and hand it back. (Same "don't over-abstract for a single use" bar as create-style.)
2. **Create the folder `references/prompt-<content-slug>/`** (`<content-type>-<placement>`,
   kebab-case) and copy the foundation into it as `prompt.template.<model>.<content-slug>.md` — copy
   [prompt.template.md](prompt.template.md) or the model-specific
   [prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md). This is the literal
   starting point — the foundation is already in it. Any example/reference images for this template
   live in the same folder.
3. **Choose the style** this template renders in — an existing named style (see
   [design-system.md](design-system.md) §5) or, if none fits, run **create-style** first.
4. **Pin the semantic constants in the copy** — transcribe the chosen style's Fixed properties,
   Palette, and Prohibited into the Prompt clauses (per the clause table), set the placement's
   `--aspect-ratio` / size, fix the content type + placement, and write the default persona +
   message-framework guidance. Leave the SUBJECT, mood, brand-color choice, per-instance title, and
   concrete reference-image paths as `[placeholders]`. **List every reference image directly**: give
   each one its own Image Input row and its own `Image N — …` block in the prompt's REFERENCE IMAGES
   section, and make the script call pass one `--image` per listed image in the same order — the
   table, the prompt blocks, and the `--image` args must line up 1:1.
5. **Keep any brand hex as a placeholder or a fresh-read note**, never a memorized value — the
   template says _which_ palette role to use; the run reads the actual hex from the create-deck
   skill's design-system reference §1 (see [design-system.md](design-system.md) §1) at fill time.
6. **Trim what specialization made redundant** — a pinned template can drop the generic build
   guidance it no longer needs, but keep enough that filling the remaining `[placeholders]` is
   self-explanatory.
7. **Verify** by filling the new template once for a real instance and running [generate mode](mode.generate.md)
   end-to-end — open the result and confirm it matches the intended look and framing before treating
   the template as done.
