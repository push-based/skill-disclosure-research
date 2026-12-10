---
name: skill-progressive-disclosure
description: Rate an existing skill's progressive disclosure — traces the text loaded at each rung of the ladder into tmp/skill-progressive-disclosure/, then grades whether each piece is complete and sits on the right rung.
license: MIT
disable-model-invocation: true
---

# Skill Progressive Disclosure

A skill is graded on its **ladder**: general instructions → domain skill → task skill → specialised
skill. Two questions, and only two: does each rung carry **enough** to do its job, and does each
piece sit on the **earliest rung where it is always relevant, but no higher**? The rungs, the
grading criteria, and the score bands live in
[references/disclosure-ladder.md](references/disclosure-ladder.md) — read it before grading, since
this file is the process and that file is the standard the process applies.

The evidence comes from a trace, not from recall: the script walks the pointer graph, writes the
exact text loaded at each rung to `tmp/skill-progressive-disclosure/<name>-<datetime>/trace/`,
scores the mechanical checks, and renders `report.md` from
[assets/report.template.md](assets/report.template.md) with every judged row set to `TBD`. When a
report should say or order something different, edit that template — the script fills `{{MARKER}}`s
and composes no prose, so the shape changes without touching the script.

**One run produces one graded report.** The script's output is a mid-run state, not a deliverable:
steps 3-7 read the trace and turn every `TBD` into a verdict, and the run is over when the banner
reads graded. Grading is the default and the whole point — the mechanical checks exist to focus it,
not to replace it. Stopping at the script is only acceptable when something blocks the reading
(the trace is empty, the target was wrong), and then say that plainly instead of handing over a
scaffold as if it were a rating.

## Process

1. **Name the target.** Resolve which skill is under evaluation — a name (`persona`) or a path
   (`skills/editorial/persona`). Done when a `SKILL.md` exists at the resolved path.

2. **Trace it.** Run the script from the repo root:

   ```bash
   pnpm rate <skill-name-or-path> --out tmp/skill-progressive-disclosure/<name>-<datetime>
   node skills/skill-progressive-disclosure/scripts/report.mjs <that-dir>/trace.json
   ```

   The first command traces: it scans rungs 0-2 whole, follows explicit pointers to rung 3 within
   the depth limit (default 5), writes the exact text loaded per rung to `trace/`, and writes
   `trace.json` — the model, the mechanical findings and the score. The second renders `report.md`
   from that JSON and nothing else. Anything past the limit is reported as **not
   observed** — raise `--max-depth` and re-run rather than grading around it.

   It prints the run directory, the mechanical score with its band, and every `warn`/`fail`. What it
   writes is an ungraded scaffold — continue straight into step 3 rather than reporting the score.
   Done when `report.md` and `trace/` exist under the printed
   `tmp/skill-progressive-disclosure/<name>-<datetime>/`.

3. **Read the trace in load order.** Open every file in `trace/`, lowest rung first — the filename
   prefix is `<rung>-<order>-<flattened source path>`, and each file's header states the rung, the
   pointer depth, the lines scanned out of the file's total, and what reached it. Each trace file
   holds exactly the scanned lines, so it is the whole evidence the grade may rest on. Read the
   standard in [references/disclosure-ladder.md](references/disclosure-ladder.md) alongside them.
   Done when every file in `trace/` has been read, and the scan-scope table's partial scans and
   depth cuts are accounted for.

4. **Grade A · minimum information.** Answer all six questions in the standard against rungs 0-2
   only — rung 3 never marks a question answered — and cite the file **and line range** carrying
   each answer. Use the five verdicts from the standard: `answered`, `late`, `missing`,
   `unreachable`, `not observed`. Done when all six rows carry a verdict and a line-range citation,
   and the ones that fail name what an agent would have to guess.

5. **Grade B · information placement.** Walk every instruction block in the trace and name the rung
   it sits on and the rung it belongs on. Write one row per misplacement, each with the quote and
   the reason its target rung is the first consistently-relevant one. Finding nothing is a valid
   outcome, recorded as an explicit `None` row that says what was walked. Done when every rung-0,
   rung-1 and rung-2 block has been walked and the table states either the moves or that none exist.

6. **Grade the six validation checks** from the standard, each with the trace file and line as
   evidence. Every mechanical `warn`/`fail` the script raised must be either confirmed as a real
   defect or dismissed with a reason. Done when all six rows carry a verdict plus evidence, and no
   script finding is left unaddressed.

7. **Write the report.** Edit `report.md` in place: fill every `TBD`, rank the moves by how much
   behaviour each one makes predictable (the one that most changes what the agent does first), and
   write the verdict as the judged reading with the mechanical band quoted beside it. Then replace
   the whole ungraded-scaffold banner under the title with exactly:

   ```text
   > ✅ **Graded** — every judged section filled from the trace.
   ```

   Done when `grep -c TBD report.md` returns 0, `grep -c "Ungraded scaffold" report.md` returns 0,
   and every ranked move names a source rung and a target rung.

8. **Hand back the path and the headline.** Say the `report.md` path, the band, and the single
   highest-value move in a sentence. Done when the report is graded — verify with
   `grep -c "Ungraded scaffold" report.md` returning 0 — and the user has both the path and the one
   move.

## Failure modes to avoid

- **Grading from the SKILL.md instead of the trace** — the trace is what the agent actually loads,
  including the domain rung the skill never mentions and the reference files it reaches at depth 2.
- **Calling something missing when it was never scanned** — a depth cut or a section-scoped pointer
  makes content `not observed`. Widen the scope and re-run before claiming absence.
- **Crediting an unreachable file** — information no pointer reaches is outside the loading path,
  however plainly the file states it.
- **Treating the mechanical band as the verdict** — the script checks shape, not sufficiency. A lean
  skill that never names its output scores well and still fails A.
- **Reading only the reference files the skill advertises** — depth-2 pointers (a reference that
  points at another reference) are where load weight hides.
- **Promoting a rule because several children use it** — promote only what every child at that rung
  needs; several users is the trap the ladder exists to catch.
- **Leaving `TBD` rows in a delivered report** — an unfilled row reads as "no problem here" when it
  means "not looked at". Every run ends graded; a scaffold is something to finish, not to hand over.
- **Reporting the mechanical score as the result** — the score is one line of a graded report. Saying
  "13/13, band A" and stopping skips the half of the work that reads the files.
