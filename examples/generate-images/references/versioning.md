# Image versioning — the run tree and consistency across calls

How generated images are stored, iterated, and kept on-style. Applies to all modes.

## Output structure — versioned run tree

```
<target-folder>/                     # tmp/generate-images/ by default — ALWAYS ask the user
└── <idea-slug>/                     # one folder per image need (e.g. tsc-perf-blog-cover)
    ├── run-1/                       # one attempt; run-N increments, never clobbers
    │   ├── context/                 # optional: the content the image is for (blog post, brief)
    │   ├── generate-image.prompt.md # the confirmed artifact: table + prompt + flags + refs
    │   ├── input-img/               # refs passed via --image; <slug>-ref.html + .png for mocks
    │   └── output-img/              # generated: <idea-slug>-<n>.<ext>
    └── run-2/ …                     # refined prompt / different model — earlier runs stay put
```

- Only the target folder is user-chosen; the `<idea-slug>/run-N/…` shape is fixed. A deliverable often
  belongs in a content folder, not tmp — ask.
- `<idea-slug>` names the image need, not the prompt, and doubles as the `--filename` stem.
- Never edit a prior run in place — attempts stay comparable side by side.
- `generate-image.prompt.md` records _what was agreed at the gate_, modeled on
  [prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md) (Image Context, Image Input,
  Prompt, Output), so a later run can be judged against the agreed intent.
- `context/` is semantic grounding only — the script never reads it.

## Gathering inputs into `run-N/`

Fill the run folder before writing the prompt, so the run is reproducible later.

- **Images** → `input-img/`. Ask for references; text-only styles may legitimately have none.
- **Context** → `context/` as a file (copy it in), a link (WebFetch), or a short interview. No
  context → ask; never guess the subject.
- **Persona and story framing** → whatever the sibling skills named in SKILL.md returned, or the
  user's own answers. Write it down here; the prompt table is filled from this folder, not recall.

## Consistency across calls — no chat session, no memory

Each invocation is one independent API call with no carried-over context. Consistency comes from:

1. A specialized **prompt template** in a `prompt-<slug>` folder next to this file — style clauses,
   ratio and framing pinned in writing, the stand-in for "the model remembers the look from earlier
   in the chat". Authored by create-prompt mode. This demo copy ships none.
2. A reusable **subject** doc + reference sheet for any character/object that must stay on-model. It
   fills a prompt's `SUBJECT` field and a `character`-role Image Input; a subject is neither a style
   nor a prompt. This demo copy ships none.
3. Passing the same reference images on every call (`run-N/input-img/**`), assembled in the same Image
   Context + Image Input structure as
   [prompt.template.gemini3proimage.md](prompt.template.gemini3proimage.md).
