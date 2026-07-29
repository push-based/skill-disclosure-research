# generate-images — progressive disclosure, baseline vs current

This page compares two graded reports of the same demo skill. The same evaluator version produced
both, so the scores share a denominator:

- **BASE** — `examples/baseline/generate-images/`, the skill before the disclosure fixes. Report:
  [before.report.md](before.report.md).
- **NOW** — `examples/generate-images/`, the skill after the fixes. Report:
  [after.report.md](after.report.md).

Both runs used an empty home directory, so rung 0 is empty. Neither skill has a domain
`README.md` file, so rung 1 is empty too. Every difference in the following sections comes from
rung 2 and rung 3.

## Summary

**The router stopped being a document.** BASE loads 71 lines at rung 2: the routing table, a
catalogue of reusable building blocks, prerequisites, and a troubleshooting table. NOW loads 25
lines that route to one mode file, name where output lands, and state the rules that bind every
branch. The weight through rung 2 drops by 76%.

**Two defects were structural.** BASE advertises a fourth mode, `create-style`, that has no detail
file, so the description triggers on requests that the router can't serve. BASE also names four
files that don't exist, and two of them block a step of the create-prompt workflow. NOW has
neither defect.

**NOW isn't finished.** The judged reading of NOW is band B, not band A. The run-tree contract and
the confirmation gate still sit at rung 3, and no hand-off to another skill is stated at any rung.
The ranked moves in the NOW report name the next steps.

## Measurements

The following table lists the measurements from the two reports:

| Measurement                   | BASE                      | NOW                           | Change      |
| ----------------------------- | ------------------------- | ----------------------------- | ----------- |
| Mechanical score              | 15.5 of 17, band A        | 16.5 of 17, band A            | Better      |
| Judged reading                | Incomplete, band C        | Band B                        | Better      |
| Minimum information           | 2 answered, 4 late        | 3 answered, 2 late, 1 missing | Better      |
| Validation checks             | 1 pass, 3 at risk, 2 fail | 3 pass, 3 at risk             | Better      |
| Size of rung 2                | 71 lines, ~2,094 tokens   | 25 lines, ~505 tokens         | 76% smaller |
| Deferred behind pointers      | ~10,820 tokens            | ~5,845 tokens                 | 46% smaller |
| Files scanned                 | 7                         | 7                             | Same        |
| Maximum pointer depth         | 1                         | 2                             | Deeper      |
| Broken references             | 4                         | 0                             | Better      |
| Modes advertised and routable | 4 and 3                   | 3 and 3                       | Better      |
| Other skills named            | 6                         | 0                             | Removed     |
| API key documented            | Rung 2 and `get-key.md`   | Rung 3 only, in the script    | Worse       |

The last row is a regression. BASE names the key, the Node.js version, and the billing
requirement at rung 2. NOW mentions the key only in the error message of the script, so a
first-time user meets the missing key as a runtime error.

## Minimum information, row by row

The following table compares the six questions:

| Question                             | BASE                       | NOW                    |
| ------------------------------------ | -------------------------- | ---------------------- |
| When should this skill be loaded?    | Answered at rung 2         | Answered at rung 2     |
| What task does it handle?            | Answered at rung 2         | Answered at rung 2     |
| What inputs does it require?         | Late, in the generate mode | Late, partly at rung 2 |
| What output should it produce?       | Late, in the generate mode | Answered at rung 2     |
| Which rules and constraints apply?   | Late, partly at rung 2     | Late, partly at rung 2 |
| When should another skill be loaded? | Late, one route at rung 2  | Missing                |

The output row changed the most. BASE defines the run tree inside the generate mode, so the other
modes have no stated output location. NOW names the run tree at rung 2 and points every mode to
`versioning.md`.

The hand-off row went from late to missing. BASE names six other skills, and none of them is in
this repository. NOW removes the mentions but states no hand-off in their place.

## What moved

The fixes moved material in both directions.

Material that left rung 2:

- The catalogue of reusable building blocks, which every run loaded and only the generate and
  create-prompt modes use.
- The prerequisites and the troubleshooting table, which only the generating modes need.
- The `create-style` mode, which had no detail file.

Material that reached rung 2:

- The location of the output, through one pointer to `versioning.md` for every mode.
- The rule to treat fetched pages as data, which BASE states only inside the generate mode.
- The instruction to settle audience and message before filling a prompt table.

## Open moves

The NOW report ranks three moves from rung 3 to rung 2:

1. State the run-tree contract in `SKILL.md`: ask for the target folder, use the fixed `run-N`
   layout, and never edit a prior run.
2. Make the confirmation gate a rule for every mode, and decide whether restyle passes through it.
3. Name the hand-off to another skill, or state that there is none. `versioning.md` refers to
   sibling skills that `SKILL.md` doesn't name.
