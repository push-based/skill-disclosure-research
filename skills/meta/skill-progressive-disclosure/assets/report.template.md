<!-- markdownlint-disable MD055 MD056 -->
<!--
  HOW TO USE — this file is the shape of every rating report; the report is this file with each
  {{MARKER}} replaced. scripts/skill-progressive-disclosure.mjs fills the machine-known markers
  and leaves the judged tables as `TBD` rows for the agent to complete in place.

  Edit this template to change what a report says or how it is ordered — the script substitutes
  markers and never composes prose, so nothing here needs a code change to follow.

  These leading comment blocks are stripped from the rendered report. Every marker below must
  appear exactly once; an unknown or leftover {{MARKER}} makes the script exit non-zero.

  {{TRACE_ROWS}} and {{CHECK_ROWS}} each expand to a whole block of table rows, pipes included,
  so they sit on a bare line under the header — this file is in .prettierignore to keep a
  formatter from wrapping them into a single-cell row and breaking the substitution.

  `TBD` marks an unfilled cell, never a result. A negative result is written out — `None`, `no`,
  `pass` — because a report is read as a claim about what was checked, and a blank cell claims
  nothing while looking like everything is fine.

  {{STATUS}} renders the ungraded-scaffold banner. Grading replaces that line with the graded one
  it names — a report is only finished when the banner says so and no `TBD` remains.

  Filled by the script:
    {{STATUS}} {{NAME}} {{SKILL_PATH}} {{INVOCATION}} {{RUN}} {{TRACE_DIR}} {{FILE_COUNT}}
    {{ALWAYS_TOKENS}} {{DEFERRED_TOKENS}} {{TRACE_ROWS}} {{GENERAL_MISSING}}
    {{PARTIAL_SCANS}} {{NOT_OBSERVED}} {{PATH_MAP}} {{POINTER_GRAPH}} {{CYCLES}}
    {{REACHED_ASSETS}} {{CHECK_ROWS}} {{SCORE}} {{PERCENT}} {{BAND}} {{CROSS_SKILL}}
  Left for the agent:
    the `TBD` cells in A, B, Validation checks, Ranked moves, and Verdict.
-->

# Progressive disclosure — {{NAME}}

{{STATUS}}

- **Skill:** `{{SKILL_PATH}}`
- **Invocation:** {{INVOCATION}}
- **Run:** {{RUN}}
- **Trace:** `{{TRACE_DIR}}` ({{FILE_COUNT}} file(s), the exact text loaded per rung)
- **Always-loaded weight:** ~{{ALWAYS_TOKENS}} tokens through rung 2; ~{{DEFERRED_TOKENS}} tokens wait behind pointers.

## Scan scope

What was scanned, at which rung, and how it entered the load path. Paths start at the skill folder; anything above it is the full repo path. A file present at a rung is scanned whole unless a pointer names one section.

| Rung | Source | Pointer depth | Lines scanned | Tokens | Reached by |
| ---- | ------ | ------------- | ------------- | ------ | ---------- |
{{TRACE_ROWS}}

{{GENERAL_MISSING}}

{{PARTIAL_SCANS}}

{{NOT_OBSERVED}}

### Path map

Nodes banded by the pointer depth at which each file first becomes reachable. Leaf assets collapse to one node per folder.

{{PATH_MAP}}

<details>
<summary>Every pointer edge, with the source line it was found on</summary>

{{POINTER_GRAPH}}

</details>

{{CYCLES}}

{{REACHED_ASSETS}}

## Mechanical checks

| Status         | Check | Detail |
| -------------- | ----- | ------ |
{{CHECK_ROWS}}

**Mechanical score: {{SCORE}} ({{PERCENT}}%, band {{BAND}})** — pass 1, warn 0.5, fail 0; `info` rows carry context and are not scored. The band is a floor, not the verdict.

## A · Minimum information

Answer each from rungs 0-2 alone, citing the file **and line range** that carries the answer. All six answered by rung 2 is the target: it means the skill routes and starts without opening rung 3. Rung 3 never marks a question answered.

Verdicts: `answered` · `late` (found only at rung 3) · `missing` (in no scanned file) · `unreachable` (in a known file no pointer reaches) · `not observed` (outside the scanned lines or past the depth limit).

| Question                             | Answered at | Verdict | Evidence |
| ------------------------------------ | ----------- | ------- | -------- |
| When should this skill be loaded?    | TBD         | TBD     | TBD      |
| What task does it handle?            | TBD         | TBD     | TBD      |
| What inputs does it require?         | TBD         | TBD     | TBD      |
| What output should it produce?       | TBD         | TBD     | TBD      |
| Which rules and constraints apply?   | TBD         | TBD     | TBD      |
| When should another skill be loaded? | TBD         | TBD     | TBD      |

## B · Information placement

One row per misplacement: quote it, name the rung it sits on, name the rung it belongs on, and say why that target is the first rung where it is consistently relevant.

Finding nothing is a valid outcome — after every rung-0, rung-1 and rung-2 block has been walked. Say so in one row (`_None_ | — | — | walked every block; each piece sits on its earliest consistently-relevant rung`) rather than leaving the row unfilled. The two are not the same claim: an unfilled row means nobody looked, `None` means somebody looked and the ladder held.

| Instruction | Sits at | Belongs at | Why |
| ----------- | ------- | ---------- | --- |
| TBD         | TBD     | TBD        | TBD |

## Validation checks

| Check                                                                           | Verdict | Evidence |
| ------------------------------------------------------------------------------- | ------- | -------- |
| A skill can be selected from the user request.                                  | TBD     | TBD      |
| The loaded skill contains enough information to proceed.                        | TBD     | TBD      |
| Unrelated instructions are not loaded.                                          | TBD     | TBD      |
| Child skills inherit shared information instead of repeating it.                | TBD     | TBD      |
| Specialised details are loaded only when required.                              | TBD     | TBD      |
| No instruction depends on information stored in a skill that may not be loaded. | TBD     | TBD      |

{{CROSS_SKILL}}

## Ranked moves

Ranked by how much behaviour each one makes predictable. Every move names a source rung and a target rung.

1. TBD

## Verdict

TBD
