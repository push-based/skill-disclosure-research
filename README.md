# Progressive disclosure lint for agent skills

This repository measures how an agent skill spends the context window. It traces which text an
agent loads at each step of using a skill, checks the structure of that load path, and gives a
grader the evidence to judge whether each instruction sits in the right place.

The repository holds three parts:

- **A lint engine** in `tooling/lint/` that runs 20 to 22 mechanical checks on each skill.
- **An evaluator skill** in `skills/skill-progressive-disclosure/` that turns one traced run into
  a graded report.
- **A demo skill** in two versions: `examples/baseline/generate-images/` before the disclosure
  fixes and `examples/generate-images/` after them. The stored reports grade both.

## Problem

A skill is a folder of instructions that an agent loads in stages. The description is in the
context window on every turn. The `SKILL.md` file loads when the skill is selected. Reference
files load only when the text points to them.

Each stage has a cost and a risk:

- Text that loads too early costs tokens on every run, including runs that never use it.
- Text that loads too late, or that no pointer reaches, is not there when the agent decides what
  to do. The agent then guesses.

Both failures are invisible in a review of one file, because they depend on how the files point
to each other. This repository makes the load path explicit and measurable.

## Model: the disclosure ladder

The model places every instruction on one of four rungs. A rung is a stage of loading.

The following diagram shows the four rungs and how the agent moves between them:

![The disclosure ladder: rungs 0, 1, and 2 load whole in order, and rung 3 loads only through a pointer at a depth of 1 to 5](docs/images/disclosure-ladder.svg)

Rungs 0, 1, and 2 load whole. Rung 3 loads only through a pointer, which is a link or a path that
one file gives to another file. A chain of pointers has a depth, and the engine follows chains to
a depth of 5.

The model has one core rule: an instruction belongs on the earliest rung, the one with the
lowest number, where it is always relevant. An instruction that every branch needs moves to an
earlier rung. An instruction that only several branches use stays on a later rung.

For the full standard, see
[The disclosure ladder](skills/skill-progressive-disclosure/references/disclosure-ladder.md).

## Method

The method separates what a program can decide from what needs judgment. Checks are grouped by
what they must look at to decide, not by topic.

The following table lists the three tiers:

| Tier          | Looks at                    | Decides                                                                               | Where it runs              |
| ------------- | --------------------------- | ------------------------------------------------------------------------------------- | -------------------------- |
| 1 · Syntax    | One file's bytes            | Whether the text is well formed                                                       | `tooling/lint/syntax/`     |
| 2 · Structure | Paths and the pointer graph | Whether the tree is wired correctly                                                   | `tooling/lint/disclosure/` |
| 3 · Semantics | The meaning of the prose    | Whether each rung carries enough, and whether each instruction sits on the right rung | The evaluator skill        |

Tiers 1 and 2 give the same answer on every run. Tier 3 is a judged report. A run of tiers 1 and
2 with no failures means that nothing is structurally broken. It does not mean that the skill is
well disclosed.

### Pipeline

One engine serves the lint run and the graded report, so a finding in the lint run and a row in a
report come from the same computation.

The following diagram shows the path from a skill folder to a graded report:

![The pipeline: graph.mjs and rules.mjs feed both the lint run and the trace, which report.mjs renders for a grading pass](docs/images/pipeline.svg)

A traced run writes three artifacts:

- **`trace/`** holds the exact lines scanned for each source file, one file per source. Each
  file's header states the rung, the pointer depth, the scanned range out of the file's total
  lines, and what reached the file.
- **`trace.json`** holds the scan record, the pointer graph, and the findings.
- **`report.md`** is rendered from
  `skills/skill-progressive-disclosure/assets/report.template.md`. The mechanical checks are scored.
  The judged sections are empty until the grading pass fills them.

A report carries a banner that says it is ungraded until every judged section is filled, so
nobody reads a script run as a rating.

### Path map

Each report includes a path map: the pointer graph, with files grouped by the pointer depth at
which they first become reachable.

The following path map comes from a trace of the demo skill after the fixes, an image generation
skill that has three modes. The entry file points to one file for each mode and to the run-tree
reference. The prompt template and the script sit at depth 2:

![Path map of the demo skill after the fixes: SKILL.md, four files at depth 1, and the prompt template and script at depth 2](docs/images/path-map.svg)

The engine scans each shared file once and reports the other pointers to it as edges that
converge on a file it already scanned.

## Checks

The registry defines 23 checks, and 20 to 22 of them apply to one skill. Only three checks can
fail a lint run, because a gate must be right every time and only those three decide from a fact.
Most of the other checks read prose with keyword patterns or compare against a threshold, so the
engine reports their results and tolerates them.

The following table lists every check and its weight. A check with the weight _gating_ fails the
lint run. A check with the weight _reported_ returns a pass, a warning, or a failure without
failing the lint run. A check with the weight _info_ describes the run and is never scored.

| Check                      | Passes when                                                                                                                   | Weight   |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------- |
| `frontmatter`              | The name matches the folder and a description is present                                                                      | Gating   |
| `pointers-resolve`         | Every pointer resolves and every named asset exists                                                                           | Gating   |
| `report-template`          | The report template carries exactly the markers that the renderer fills. Applies only to a skill that ships a report template | Gating   |
| `license`                  | The frontmatter states a license                                                                                              | Reported |
| `description-shape`        | A user-invoked description stays at 220 characters or fewer. Applies only to a user-invoked skill                             | Reported |
| `triggers`                 | A model-invoked description says when to load the skill. Applies only to a model-invoked skill                                | Reported |
| `inputs`                   | `SKILL.md` names what the skill needs before it can run                                                                       | Reported |
| `output`                   | `SKILL.md` names the deliverable                                                                                              | Reported |
| `routing`                  | `SKILL.md` names when to load another skill instead                                                                           | Reported |
| `completion-criteria`      | Every ordered step ends on something checkable                                                                                | Reported |
| `unreachable`              | Every shipped file is reachable through a pointer                                                                             | Reported |
| `anchors-resolve`          | Every pointer to a section resolves to a heading                                                                              | Reported |
| `pointer-cycles`           | No chain of pointers loops back to a file on the same chain                                                                   | Reported |
| `pointer-conditions`       | The wording of each pointer says when to open the file                                                                        | Reported |
| `disclosure-ratio`         | A large `SKILL.md` keeps more text behind pointers than inline                                                                | Reported |
| `sprawl`                   | `SKILL.md` stays under 20,000 characters and 400 lines                                                                        | Reported |
| `duplication-across-rungs` | No passage is carried on two rungs                                                                                            | Reported |
| `role-alias`               | No folder at the skill root uses a rejected synonym for a role folder                                                         | Reported |
| `unknown-role-dir`         | Every folder at the skill root is `references/`, `scripts/`, `assets/`, or `examples/`                                        | Reported |
| `stray-at-skill-root`      | No unexpected loose file sits at the skill root                                                                               | Reported |
| `invocation`               | Not scored: states whether the model or the user invokes the skill                                                            | Info     |
| `scan-scope`               | Not scored: states what was scanned whole, by section, or cut by the depth limit                                              | Info     |
| `duplication-siblings`     | Not scored: lists passages repeated between files on one rung. Appears only when such passages exist                          | Info     |

For the reasoning behind each check, see [Tier 2 · Structure](tooling/lint/docs/structure.md).

### Score

The mechanical score counts a pass as 1, a warning as 0.5, and a failure as 0. Checks with the
weight _info_ aren't scored. A run of the demo skill applies 20 checks, and 3 of them are info
checks, so its score is out of 17. The ratio of points to scored checks gives a band:

- **Band A:** 0.90 or higher.
- **Band B:** 0.75 or higher.
- **Band C:** 0.60 or higher.
- **Band D:** lower than 0.60.

The band is a floor, not the verdict. A skill can score in band A and still never state its
output. The report states the mechanical band and the judged verdict separately, and the judged
verdict leads. The grader states the judged verdict on the same A to D scale.

### Judged sections

The grading pass answers three sets of questions from the trace, and cites a file and a line
range for each answer:

- **Minimum information.** Six questions that rungs 0 to 2 must answer: when to load the skill,
  what task it handles, what inputs it needs, what output it produces, which rules apply, and
  when to load another skill. An answer found only at rung 3 is marked `late`.
- **Information placement.** One row for each instruction that sits on the wrong rung, with the
  rung where it sits, the rung where it belongs, and the reason.
- **Validation.** Six properties: the skill is selectable from a request, the loaded text is
  sufficient, no unrelated instruction loads, shared text is inherited and not repeated,
  specialized detail is deferred, and no instruction depends on a skill that might not be loaded.

A grader uses five verdicts: `answered`, `late`, `missing`, `unreachable`, and `not observed`.
The verdict `not observed` means that the text was outside the scanned lines or past the depth
limit, so it is neither present nor missing.

## Results from the demo skill

The baseline version of the demo skill shows three structural defects:

- A description advertised a mode that had no detail file, so the description triggered on
  requests that the skill could not route.
- Four files were named in the text and absent on disk.
- The rules that bind every run, such as where output lands, lived in the file of one mode.

### Case study: one skill before and after

The demo skill was graded before and after the findings were fixed, with the same evaluator
version. The folder `examples/baseline/generate-images/` holds the version before the fixes, and
`examples/generate-images/` holds the version after them. Both reports and the comparison are in
`skills/skill-progressive-disclosure/assets/`.

The following table gives the measurements from the two graded reports:

| Measurement                   | Baseline                  | After                         | Change      |
| ----------------------------- | ------------------------- | ----------------------------- | ----------- |
| Mechanical score              | 15.5 of 17, band A        | 16.5 of 17, band A            | Better      |
| Judged reading (A to D)       | Incomplete, band C        | Band B                        | Better      |
| Minimum information           | 2 answered, 4 late        | 3 answered, 2 late, 1 missing | Better      |
| Validation properties         | 1 pass, 3 at risk, 2 fail | 3 pass, 3 at risk             | Better      |
| Size of rung 2                | 71 lines, ~2,094 tokens   | 25 lines, ~505 tokens         | 76% smaller |
| Deferred behind pointers      | ~10,820 tokens            | ~5,845 tokens                 | 46% smaller |
| Broken references             | 4                         | 0                             | Better      |
| Modes advertised and routable | 4 and 3                   | 3 and 3                       | Better      |
| Maximum pointer depth         | 1                         | 2                             | Deeper      |
| API key documented            | At rung 2                 | At rung 3 only                | Worse       |

The mechanical band is A for both versions, and the judged reading separates them. The mechanical
checks detect words such as an input or an output at rung 2. The grader checks whether those words
are enough to start a run.

The last row is a regression that the report records on purpose. The prerequisite text left
rung 2, so a first-time user meets the missing key as a runtime error.

### What the gate cannot decide

Two observations set the policy for which checks gate:

- `pointer-conditions` failed a skill because some pointers lacked a cue word, and those
  pointers were correct. A keyword pattern cannot gate.
- The markdownlint rule `pointer-target` found broken pointers that the lint run did not report.
  The lint run follows the load path, and markdownlint runs over file patterns, so it reaches
  files that no pointer touches.

## Run the checks

The engine uses only built-in Node.js modules. The commands in this section were run with
Node.js 22. Run every command from the repository root, because the engine finds the root by the
`package.json` file.

To run every check, install the tools and run the `pnpm check` script. The script runs tiers 1
and 2 in order: Prettier, markdownlint, the strict skill-doc profile, the disclosure lint, the
evaluator smoke test, and the ruff format check. The ruff step needs `ruff` on `PATH`.
Continuous integration runs the same script.

```bash
pnpm install
pnpm check
```

The following commands run parts of the pipeline on their own and need no installed packages.

To lint every skill under `skills/`, run the lint command. The command exits with a nonzero
status when a gating check fails:

```bash
node tooling/lint/disclosure/cli.mjs
```

To get the same run as JSON, with every check and not only the checks that have findings, add the
`--json` flag:

```bash
node tooling/lint/disclosure/cli.mjs --json
```

To trace one skill and render its report, run the trace command and then the renderer:

```bash
node tooling/lint/disclosure/cli.mjs --trace SKILL --out tmp/run
node skills/skill-progressive-disclosure/scripts/report.mjs tmp/run/trace.json
```

Replace `SKILL` with the name of a skill folder or with a path to one. To trace the demo skill,
use `examples/generate-images` or `examples/baseline/generate-images`. The second command writes
`tmp/run/report.md` with ungraded rows. To grade the report, give an agent the
`skill-progressive-disclosure` skill and follow the process in its `SKILL.md` file.

The `package.json` file wraps these commands in scripts:

- `lint:disclosure` runs the lint command.
- `lint:disclosure:json` runs the lint command with `--json`.
- `rate` runs the trace command. Add the skill and `--out` after it.
- `smoke:evaluator` traces the evaluator skill and renders its report, as a smoke test of the
  pipeline.

## Repository layout

The repository has the following folders:

- **`tooling/lint/disclosure/`:** the engine. `graph.mjs` is the model, `rules.mjs` is the check
  registry, `format.mjs` renders findings, and `cli.mjs` is the entry point.
- **`tooling/lint/rules/`:** eight of the checks as markdownlint custom rules, so each finding
  comes with a file and a line that an editor can open.
- **`tooling/lint/syntax/`:** a strict markdownlint profile for skill documents.
- **`tooling/lint/docs/`:** the rule-by-rule documentation for tiers 1 and 2.
- **`skills/skill-progressive-disclosure/`:** the evaluator skill, its report template, the
  ladder standard, and the report renderer.
- **`examples/`:** the demo skill, before the fixes in `baseline/generate-images/` and after them
  in `generate-images/`. The lint run doesn't cover this folder, because the engine lints only the
  skills under `skills/`.

## Demo skill

The demo skill is a minimal image generation skill in two versions. It's a test subject for
evaluating and researching the engine, not a supported skill, and each `SKILL.md` file says so:

- **`examples/baseline/generate-images/`:** the version before the disclosure fixes. It keeps its
  defects on purpose: the mode without a detail file, the broken references, and the rules that
  live in one mode file.
- **`examples/generate-images/`:** the version after the fixes.

Both versions leave out the chart mode, the theme file with brand colors and sizes, the
specialized prompt templates, and the subject references.

The skill needs an API key for an image model to generate images. The lint engine and the
evaluator don't run the skill, so they need no key.

Rung 0 depends on the computer, because the engine reads the always-loaded instruction files of
the repository and of the user who runs it. To reproduce the stored reports, trace each version
with an empty home directory:

```bash
HOME="$(mktemp -d)" node tooling/lint/disclosure/cli.mjs --trace examples/baseline/generate-images --out tmp/skill-progressive-disclosure/baseline
HOME="$(mktemp -d)" node tooling/lint/disclosure/cli.mjs --trace examples/generate-images --out tmp/skill-progressive-disclosure/after
```

## Limits

- **Keyword checks give false results.** The checks that read prose match keywords, so they can
  fail text that is correct. Only three checks gate for this reason.
- **Token counts are estimates.** The engine divides the character count by 4.
- **The depth limit is fixed.** The command follows pointers to a depth of 5. The skill text and
  the report mention a `--max-depth` flag, and the command does not read that flag.
- **The widest scan scope applies.** When one pointer names a whole file and another pointer
  names one section of it, the engine scans the whole file. The narrower intent of the second
  pointer is not what the report grades.
- **Tier 3 depends on the grader.** The judged sections come from an agent that reads the trace,
  so two grading passes can differ. The trace and the line citations are what make a verdict
  checkable.
- **The repository has no unit tests.** The evaluator smoke test in `pnpm check` is the only
  automated check of the pipeline. The synthetic skills that were used to verify section
  pointers, depth cuts, and missing assets during development are not in the repository.
