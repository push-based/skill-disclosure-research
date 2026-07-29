# The disclosure ladder — rungs, rules, and how to grade them

> The standard [skill-progressive-disclosure](../SKILL.md) grades against. Terms in bold are defined in
> [create-skill's glossary](../../create-skill/references/glossary.md); the principles behind
> them are in [writing-great-skills.md](../../create-skill/references/writing-great-skills.md).

## The rungs

```text
0  General instructions   assistant-wide behaviour, always in the window
       ↓
1  Domain skill           shared terminology and routing for a family of skills
       ↓
2  Task skill             the workflow: steps, inputs, output, constraints
       ↓
3  Specialised skill      narrow implementation detail, reached by a pointer
```

**Core rule:** every required instruction must be present before it is needed, and no earlier.
An instruction belongs on the **highest rung where it is always relevant, but no higher** — the
first rung at which it is _consistently_ true, not merely the rung where several children happen
to use it. Several children using a thing is not the promotion test; every child needing it is.

The script maps rung 0 to the always-loaded instruction files, rung 1 to the ancestor category
`README.md`/`SKILL.md`, rung 2 to the target `SKILL.md`, and rung 3 to everything reachable from
rung 2 through a pointer (depth 1, 2, … as the chain deepens).

## Scan scope by rung

Three things are distinct and the report must not blur them: what is **always loaded**, what is
**scanned to grade**, and what is **reachable only through a pointer**.

| Rung | Source                            | Scan scope                                                                   |
| ---- | --------------------------------- | ---------------------------------------------------------------------------- |
| 0    | Always-loaded instruction files   | Scan the complete files.                                                     |
| 1    | Ancestor `README.md` / `SKILL.md` | Scan the complete files on the target skill's ancestor path.                 |
| 2    | Target `SKILL.md`                 | Scan the complete file.                                                      |
| 3    | Referenced files                  | Scan only files reached through an explicit pointer, within the depth limit. |

A file included at a rung is present **whole**. Do not sample line ranges unless the runtime itself
loads a documented range — in practice, a pointer naming one section (`theme.md#canvas`). A pointer
does not promote its target to rung 2: `SKILL.md` holds the pointer, the content stays rung 3.

For every scanned file the trace records rung, path, lines scanned, total lines, and how it was
reached:

```text
R0 · instructions.md · L1–84 of 84 · always loaded
R1 · data-analytics/SKILL.md · L1–126 of 126 · ancestor
R2 · build-dashboard/SKILL.md · L1–203 of 203 · target
R3 · references/chart-rules.md · L1–97 of 97 · pointer at R2 SKILL.md:88
R3 · references/metrics.md · L40–92 of 180 · pointer names the "Retention metrics" section only
```

### Scan rules

- Scan all of rungs 0-2 before grading minimum information.
- Rung 3 never marks a minimum-information question answered.
- Follow only explicit pointers found in the scanned range of the current trace.
- Record the source line of every pointer.
- Stop at the configured maximum depth (`--max-depth`, default 5).
- Detect cycles: an edge back to a file already on its own chain is recorded, never re-scanned.
- A file no pointer reaches is outside the loading path, however useful its contents.
- Cite the supporting line range, not just the file.

### Verdict vocabulary

| Verdict        | Meaning                                                   |
| -------------- | --------------------------------------------------------- |
| `answered`     | Found in a scanned file at rung 0-2.                      |
| `late`         | Found only at rung 3.                                     |
| `missing`      | Not found in any scanned file.                            |
| `unreachable`  | Present in a known file, but no valid pointer reaches it. |
| `not observed` | Outside the scanned lines, or past the depth limit.       |

`not observed` is the honest verdict when scope, not content, is the limit — content outside the
scanned range was never looked at, so it is neither present nor missing. Widen the scope and re-run
rather than guessing.

## A · Minimum information

The skill must let the agent both _route_ and _execute_. Six questions, each answerable from the
trace through rung 2 alone — a question answered only at rung 3 is answered too late, because the
agent decides whether to open rung 3 before it has read it:

| Question                             | Answered too late if…                                            |
| ------------------------------------ | ---------------------------------------------------------------- |
| When should this skill be loaded?    | the description states identity with no trigger.                 |
| What task does it handle?            | the body opens on reference before naming the job.               |
| What inputs does it require?         | the agent has to open a reference file to learn what to ask for. |
| What output should it produce?       | no deliverable, path, or shape is named.                         |
| Which rules and constraints apply?   | a constraint that binds every branch sits behind a pointer.      |
| When should another skill be loaded? | a hand-off point is implied but never stated.                    |

Grade each with the vocabulary above, citing rung, file and line range. If the agent could not
execute or route from what rungs 0-2 carry, the skill is incomplete regardless of how good rung 3 is.

## B · Information placement

Walk every instruction block in the trace and ask: **at which rung does this first become
consistently relevant?**

- Universal behaviour → rung 0.
- Shared vocabulary and routing across the family → rung 1.
- The workflow itself → rung 2.
- Narrow implementation detail → rung 3.

Two failure directions, both worth flagging:

- **Too high** — a detail relevant to one branch sits where every run pays for it. SEO metric
  definitions in a dashboard skill are the canonical case: they belong in the SEO specialisation,
  not the general or dashboard rung.
- **Too low** — something every branch needs sits behind a pointer, so whether the agent obeys it
  is a coin-flip. Inline what every branch needs.

Write each misplacement as a move: quote, current rung, target rung, and the reason that target is
the first consistently-relevant rung.

## Validation checks

Grade each `pass`, `at risk`, or `fail`, with the trace file and line as evidence:

1. **Selectable** — the description alone lets the agent pick this skill from a user request.
2. **Sufficient** — the loaded rungs carry enough to proceed without guessing.
3. **Clean** — no unrelated instruction rides along; nothing loaded that this run does not use.
4. **Inherited** — children read shared material from the parent rung rather than restating it.
   The script's `duplication` finding is the raw signal; judge whether each repeat is inheritance
   that should have happened.
5. **Deferred** — specialised detail loads only when required, behind a pointer whose wording says
   when to open it.
6. **Self-contained** — no instruction depends on information stored in a skill that may not be
   loaded. Cross-skill mentions in the report are the candidates; a mention is fine, a _dependency_
   on unloaded content is a fail.

## Score bands

The script scores only the mechanical checks (pass 1, warn 0.5, fail 0):

| Band | Ratio  | Reading                                                                   |
| ---- | ------ | ------------------------------------------------------------------------- |
| A    | ≥ 0.90 | ships as-is; moves are polish.                                            |
| B    | ≥ 0.75 | sound structure, one or two real placement moves.                         |
| C    | ≥ 0.60 | the ladder is working against the skill; restructure before extending it. |
| D    | < 0.60 | rebuild the disclosure: the agent's behaviour here is a coin-flip.        |

The band is a floor, not the verdict. A skill can score A mechanically and still fail A · minimum
information — a lean, well-pointed skill that never states its output is worse than a fat one that
does. State the band and the judged verdict separately, and let the judged verdict lead.
