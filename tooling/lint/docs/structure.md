# Tier 2 · Structure

Every check that decides from **paths, the pointer graph, or a skill's text** — what no single file's
bytes can answer. One script, no plugin framework, no config file: the registry is the source.

| Script                                  | Command                | Decides from                      | In `pnpm check` |
| --------------------------------------- | ---------------------- | --------------------------------- | --------------- |
| `tooling/lint/structure/disclosure.mjs` | `pnpm lint:disclosure` | the graph and text of every skill | yes             |

**The script owns no rules.** It imports the model (`graph.mjs`), the checks (`rules.mjs`) and the
output shape (`format.mjs`) from inside the `skill-progressive-disclosure` skill, and runs them over
every skill. A finding here and a row in a rating report are the same computation. That is why the
script is 100 lines: resolve skills, call `checks()`, print.

The dependency points the unusual way on purpose. A skill must stay self-contained to survive being
installed on its own, so the skill cannot import from `tooling/`; `tooling/` is never distributed, so
it can import from the skill.

## 🏗️ Setup

No dependencies. Plain ESM run by Node against `process.cwd()`, so it must be invoked from the repo
root — which is what the `pnpm` script guarantees. There is no `--fix`: every finding is an edit, a
rename or a move, done by hand.

## The registry

`rules.mjs` holds all 21 checks plus two data maps: `RULE_DESCRIPTIONS` (what each check decides,
printed under the gate's summary) and `GATING_CHECKS` (which may fail a build). Each check yields a
**summary** — the prose a report row shows — and, where the model knows them, one **diagnostic** per
occurrence: `{ file, line, message }`.

That split is what makes the output usable. 176 of the findings now carry a file, 84 a line, so the
gate prints locations an editor can open instead of one long sentence. `completion-criteria` used to
emit a single 2845-character string listing every vague step; it now emits one diagnostic per step.

### Which checks may fail a build

A gate has to be right every time, so only checks that decide from a **fact** qualify:

| Check              | Decides from                                      |
| ------------------ | ------------------------------------------------- |
| `frontmatter`      | the `name`/`description` keys and the folder name |
| `pointers-resolve` | whether each pointer's target exists on disk      |
| `report-template`  | whether the template's markers match the reporter |

Everything else is reported and tolerated. Two — `triggers` and `pointer-conditions` — can return
`fail` on a skill whose wording is fine, because they read prose with a keyword regex.
`pointer-conditions` proved it immediately: it failed `author-audit-report` for 2 of 9 pointers
lacking a cue word, and those two pointers were correct. This is a policy list, not a second
implementation — the computation stays shared.

### Skill-root shape

Three checks read the entry list at a skill root, which is what makes a path say which rung its
contents sit on: `role-alias` (a rejected synonym for a role folder), `unknown-role-dir` (a folder
that is not one of `references/`, `scripts/`, `assets/`, `examples/`) and `stray-at-skill-root` (a
loose file that is not `SKILL.md`, `README.md`, `AGENTS.md`, `LICENSE` or `eval.yaml`). Everything
below a root is out of scope — inside a role folder, names are the skill author's business, and
emitted scaffolds need no exclusion list.

Observed on the working tree: **0 fail, 25 warn across 13 skills, 265 checks run** —
`completion-criteria` 10, `unreachable` 6, `pointer-cycles` 4, `pointer-conditions` 2,
`duplication-across-rungs` 1, `routing` 1, `sprawl` 1.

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
`projects/skills/.markdownlint.jsonc`. Only `PB001` and `PB008` are on: **markdownlint has a single severity, so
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
