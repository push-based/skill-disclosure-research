# Mode: generate (default)

Direct image generation from a text prompt, optionally seeded by one or more reference images for
shape/style fidelity.

## Workflow

`folder → gather → template → fill table → (mock) → CONFIRM → generate`

1. **Pick blocks** — a `references/prompt-<slug>/` template or generic
   [prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md), plus optional style/subject
   from `image-elements/`. Recurring need, no fit → **create-prompt** first.
2. **Fill the Image Context table** into the prompt template.
3. **Confirm the table — HARD GATE.** Show prompt (+ reference images). One message.
4. **Generate**
   ```bash
   node examples/generate-images/scripts/generate-images.gemini.mjs \
     "<prompt>" <target-folder>/<idea-slug>/run-N/output-img \
     --filename="<idea-slug>" [--aspect-ratio=<ratio>] [--image=<path>]... [--count=<n>]
   ```
   One call = one image; `--count` repeats; 429 → backoff.

> On refine, first ask _which_ was wrong. A wrong **subject, style, or composition** loops back to
> _fill the table_ (step 2) — fix the field, re-confirm at the gate, then generate. Only a wrong
> **execution** (right table, off-style output) loops to a new run with a tuned prompt. Chasing an
> execution fix when the table is wrong is what burns generation calls.

## Correctness checks output

1. **Check the image** — does it match the confirmed table? If not, iterate in a new run with a tuned prompt. If the table was wrong, fix it and re-confirm.
