# Tier 2 · Structure

Every check that decides from **paths, the pointer graph, or a skill's text** — what no single file's
bytes can answer. One engine, no plugin framework, no config file: the registry is the source.

| File                                 | Owns                                                        |
| ------------------------------------ | ----------------------------------------------------------- |
| `tooling/lint/disclosure/graph.mjs`  | the model: resolve a skill, extract pointers, walk, shorten |
| `tooling/lint/disclosure/rules.mjs`  | all 21 checks, `GATING_CHECKS`, `RULE_DESCRIPTIONS`         |
| `tooling/lint/disclosure/format.mjs` | how findings render                                         |
| `tooling/lint/disclosure/cli.mjs`    | both entry points                                           |

Two modes over one engine:

| Command                       | Does                                                        | In `pnpm check` |
| ----------------------------- | ----------------------------------------------------------- | --------------- |
| `pnpm lint:disclosure`        | every check over every skill; non-zero on a gating fail     | yes             |
| `pnpm lint:disclosure:json`   | the same run as JSON on stdout, all checks including passes | no              |
| `pnpm rate <skill> --out <d>` | one run: `trace/` plus `trace.json`, for a rating report    | via smoke       |

Because both modes call the same `checks()`, a finding in the gate and a row in a rating report are the
same computation — they cannot disagree.

## How it fits together

### Where the rating report comes from

`pnpm rate` writes `trace.json`; the skill's `report.mjs` renders it into `report.md`. That renderer
**imports nothing but Node** — it derives the rung numbers, the status icons, the table and the path
shortener locally rather than importing them.

The split is deliberate. The engine is repo tooling: it walks `skills`, finds the repo root by
`package.json`, and only makes sense run from here. The _process_ — read the trace in load order, fill
A and B, judge, write the verdict — is what belongs in a `SKILL.md`. One JSON file is the only thing
crossing between them, which is also what lets the report be re-rendered from a stored run without
re-tracing.

`pnpm smoke:evaluator` runs both halves, so a break in either fails `pnpm check`. That check exists
because a broken import in the renderer once passed a green pipeline.

### Which checks may fail a build

A gate has to be right every time, so only checks that decide from a **fact** qualify —
`GATING_CHECKS` in `rules.mjs`:

| Check              | Decides from                                      |
| ------------------ | ------------------------------------------------- |
| `frontmatter`      | the `name`/`description` keys and the folder name |
| `pointers-resolve` | whether each pointer's target exists on disk      |
| `report-template`  | whether the template's markers match the renderer |

Everything else is reported and tolerated. Two — `triggers` and `pointer-conditions` — can return
`fail` on a skill whose wording is fine, because they read prose with a keyword regex.
`pointer-conditions` proved it immediately: it failed `author-audit-report` for 2 of 9 pointers lacking
a cue word, and those two pointers were correct. This is a policy list, not a second implementation.

### Findings carry locations

Each check yields a **summary** — the prose a report row shows — and, where the model knows them, one
**diagnostic** per occurrence: `{ file, line, message }`. 176 findings carry a file and 84 a line.
`completion-criteria` used to emit a single 2845-character string listing every vague step; it now
emits one diagnostic per step.

### Skill-root shape

Three checks read the entry list at a skill root, which is what makes a path say which rung its
contents sit on: `role-alias` (a rejected synonym for a role folder), `unknown-role-dir` (a folder that
is not one of `references/`, `scripts/`, `assets/`, `examples/`) and `stray-at-skill-root` (a loose file
that is not `SKILL.md`, `README.md`, `AGENTS.md`, `LICENSE` or `eval.yaml`). Everything below a root is
out of scope — inside a role folder, names are the skill author's business.

Observed on the working tree: **0 fail, 3 warn across 1 skill, 21 checks run** —
`license` 1, `unreachable` 1, `pointer-cycles` 1. Of the 21, 16 pass and 2 are `info`.

## Custom markdownlint rules

Eight checks also exist as markdownlint custom rules, so they can report a `file:line`
an editor opens and be suppressed inline with `<!-- markdownlint-disable-next-line PB00x -->`.
They are **thin adapters**: every decision lives in a predicate inside the skill
(`brokenPointersIn`, `missingAnchorsIn`, `hasTriggerPhrasing`, `bodyNames`, `vagueSteps`, `isSprawling`), which the
disclosure registry uses for the rating report. One definition, two hosts.

| Rule    | Alias                       | Enabled | Why                                               |
| ------- | --------------------------- | ------- | ------------------------------------------------- |
| `PB001` | `pointer-target`            | yes     | deterministic — a target exists or it does not    |
| `PB008` | `pointer-anchor`            | yes     | deterministic — the heading exists or it does not |
| `PB002` | `skill-triggers`            | no      | keyword regex over prose                          |
| `PB003` | `skill-inputs`              | no      | keyword regex over prose                          |
| `PB004` | `skill-output`              | no      | keyword regex over prose                          |
| `PB005` | `skill-routing`             | no      | keyword regex over prose                          |
| `PB006` | `skill-completion-criteria` | no      | keyword regex over prose                          |
| `PB007` | `skill-sprawl`              | no      | a threshold a skill may knowingly exceed          |

Declared once in the root `.markdownlint-cli2.jsonc`, switched on per directory in
`skills/.markdownlint.jsonc`. Only `PB001` and `PB008` are on: **markdownlint has a single severity, so
an enabled rule is a build gate** — which is the wrong weight for a judgement about wording. The
registry still reports all seven, as warnings.

Two traps worth knowing. `"default": true` in the repo defaults enables _custom_ rules too, so each
PB rule is listed explicitly — silence is not "off". And markdownlint strips front matter before
handing a rule its lines, so these rules read the file from disk; otherwise the description is
invisible and character counts disagree with the report.

`PB001` earned its place immediately: it found nine broken pointers the disclosure gate cannot see,
because the gate follows the load path while markdownlint runs over globs and so reaches `assets/`
files and ancestor `README.md`s that no pointer touches.

## What stays in the evaluator

The migration is complete: **no check logic is left in the evaluator at all.** It imports `checks()`
from the registry and renders the result as the report's mechanical-checks table. Every one of the 18
checks now also runs as a lint, over all skills, on every commit — instead of over the one skill a
human chose to grade.

What the evaluator still owns is everything a rule cannot decide: reading the traced text and grading
whether each rung carries enough, and whether each piece sits on the earliest rung where it is always
relevant. It also keeps `crossSkillMentions`, which feeds a report section rather than a check.

Three checks are `info` rows rather than pass/fail — `invocation`, `scan-scope` and
`duplication-siblings`. They describe the run, not the skill, and are never scored.
