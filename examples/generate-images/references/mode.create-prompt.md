# Mode: create-prompt

Authors a **reusable prompt template** for one recurring content-type + placement (workshop cover, blog
cover, …), so future runs fill a few blanks instead of rebuilding the prompt. A genuine one-off needs no
template — build the prompt inline and hand it back.

A specialized template is a copy of the foundation
[prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md) — whose rules all still apply —
with the **look and format pinned** and only the **per-image topic left open**.

## Steps

1. **Create `references/prompt-<content-type>-<placement>/`** (kebab-case) and copy the foundation in as
   `prompt.template.<model>.<content-slug>.md`. Always its own folder — reference images live beside it.
   These are the files generate mode globs (`references/prompt-*/prompt.template.*.md`).
2. **Pin the constants** — content type + placement; the style it always renders in, written out as
   Prompt clauses (fixed properties, palette, what's prohibited), leaving only the intentionally
   variable parts open; the `--aspect-ratio`; a default audience + message framing a run may
   override; and the reference-image _pattern_ (e.g. "first `--image` = the tech logo,
   silhouette-preserved").
3. **Leave open as `[placeholder]`** — SUBJECT, mood, brand-color choice, per-instance title, concrete
   image paths.
4. **Trim** the generic build guidance specialization made redundant, keeping the remaining
   `[placeholders]` self-explanatory.
5. **Verify** — fill it once for a real instance, generate, and open the image:
   ```bash
   node examples/generate-images/scripts/generate-images.gemini.mjs \
     "<prompt>" <out-dir> --filename="<stem>" [--aspect-ratio=<ratio>] [--image=<path>]...
   ```
