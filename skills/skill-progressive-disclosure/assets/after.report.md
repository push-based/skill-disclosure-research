# Progressive disclosure — generate-images

> ✅ **Graded** — every judged section filled from the trace.

- **Skill:** `examples/generate-images/SKILL.md`
- **Invocation:** model-invoked
- **Trace:** `tmp/skill-progressive-disclosure/after/trace` (7 file(s), the exact text loaded per rung)
- **Always-loaded weight:** ~505 tokens through rung 2; ~5845 tokens wait behind pointers.

## Scan scope

What was scanned, at which rung, and how it entered the load path. Paths start at the skill folder; anything above it is the full repo path. A file present at a rung is scanned whole unless a pointer names one section.

| Rung | Source                                                          | Pointer depth | Lines scanned | Tokens | Reached by                                                   |
| ---- | --------------------------------------------------------------- | ------------- | ------------- | ------ | ------------------------------------------------------------ |
| R2   | `generate-images/SKILL.md`                                      | 0             | L1–25 of 25   | ~505   | target                                                       |
| R3   | `generate-images/references/mode.generate.md`                   | 1             | L1–31 of 31   | ~377   | pointer at R2 generate-images/SKILL.md:15                    |
| R3   | `generate-images/references/mode.restyle.md`                    | 1             | L1–17 of 17   | ~201   | pointer at R2 generate-images/SKILL.md:16                    |
| R3   | `generate-images/references/mode.create-prompt.md`              | 1             | L1–30 of 30   | ~436   | pointer at R2 generate-images/SKILL.md:17                    |
| R3   | `generate-images/references/versioning.md`                      | 1             | L1–50 of 50   | ~753   | pointer at R2 generate-images/SKILL.md:20                    |
| R3   | `generate-images/references/prompt.template.gemini3proimage.md` | 2             | L1–130 of 130 | ~1986  | pointer at R3 generate-images/references/mode.generate.md:11 |
| R3   | `generate-images/scripts/generate-images.gemini.mjs`            | 2             | L1–253 of 253 | ~2093  | pointer at R3 generate-images/references/mode.generate.md:17 |

> Absent general-instruction sources (nothing loads at rung 0 from them): `CLAUDE.md`, `AGENTS.md`, `.claude/CLAUDE.md`, the user-level `.claude/CLAUDE.md` (the run used an empty home directory)

> Nothing was cut by the depth limit of 5 — the whole pointer graph was followed.

### Path map

Nodes banded by the pointer depth at which each file first becomes reachable. Leaf assets collapse to one node per folder.

```mermaid
flowchart TB
  subgraph D0["Depth 0 · Entry"]
    n1["SKILL.md"]
  end
  subgraph D1["Depth 1 · Direct references"]
    n2["mode.generate.md"]
    n3["mode.restyle.md"]
    n4["mode.create-prompt.md"]
    n5["versioning.md"]
  end
  subgraph D2["Depth 2 · Shared resources"]
    n6["prompt.template.gemini3proimage.md"]
    n7["generate-images.gemini.mjs"]
  end
  n1 --> n2
  n1 --> n3
  n1 --> n4
  n1 --> n5
  n2 --> n6
  n2 --> n7
  n3 --> n7
  n3 --> n6
  n4 --> n6
  n4 --> n7
  n5 --> n6
```

<details>
<summary>Every pointer edge, with the source line it was found on</summary>

- `generate-images/SKILL.md`:15 → `generate-images/references/mode.generate.md`
- `generate-images/SKILL.md`:16 → `generate-images/references/mode.restyle.md`
- `generate-images/SKILL.md`:17 → `generate-images/references/mode.create-prompt.md`
- `generate-images/SKILL.md`:20 → `generate-images/references/versioning.md`
- `generate-images/references/mode.generate.md`:11 → `generate-images/references/prompt.template.gemini3proimage.md`
- `generate-images/references/mode.generate.md`:17 → `generate-images/scripts/generate-images.gemini.mjs`
- `generate-images/references/mode.restyle.md`:9 → `generate-images/scripts/generate-images.gemini.mjs` _(already scanned)_
- `generate-images/references/mode.restyle.md`:13 → `generate-images/references/prompt.template.gemini3proimage.md` _(already scanned)_
- `generate-images/references/mode.create-prompt.md`:8 → `generate-images/references/prompt.template.gemini3proimage.md` _(already scanned)_
- `generate-images/references/mode.create-prompt.md`:27 → `generate-images/scripts/generate-images.gemini.mjs` _(already scanned)_
- `generate-images/references/versioning.md`:23 → `generate-images/references/prompt.template.gemini3proimage.md` _(already scanned)_

</details>

> 5 further edge(s) converge on files already scanned from another branch — counted once, listed in the graph above.

## Mechanical checks

| Status  | Check                      | Detail                                                                        |
| ------- | -------------------------- | ----------------------------------------------------------------------------- |
| ✅ pass | `frontmatter`              | name matches the directory and a description is present                       |
| ✅ pass | `role-alias`               | no role folder uses a rejected synonym                                        |
| ✅ pass | `unknown-role-dir`         | every folder at the root declares a role                                      |
| ✅ pass | `stray-at-skill-root`      | only conventional files sit loose at the root                                 |
| ⚠️ warn | `license`                  | no "license" in frontmatter — the repo convention states one where it matters |
| ℹ️ info | `invocation`               | model-invoked — description sits in the window every turn                     |
| ✅ pass | `triggers`                 | description carries trigger phrasing (291 chars)                              |
| ✅ pass | `inputs`                   | SKILL.md names what the skill needs before it can run                         |
| ✅ pass | `output`                   | SKILL.md names the deliverable it produces                                    |
| ✅ pass | `routing`                  | SKILL.md names when to load another skill instead                             |
| ℹ️ info | `completion-criteria`      | no ordered steps — all-reference skill, graded on its rules instead           |
| ✅ pass | `pointers-resolve`         | 11 pointers all resolve, and every named asset exists                         |
| ✅ pass | `unreachable`              | every shipped file is reachable through a pointer                             |
| ✅ pass | `anchors-resolve`          | every section pointer resolves to a heading                                   |
| ✅ pass | `pointer-cycles`           | no pointer cycles                                                             |
| ℹ️ info | `scan-scope`               | 7 file(s) scanned whole, 0 scanned as a named section; pointer depth limit 5  |
| ✅ pass | `pointer-conditions`       | 4/4 pointers state when to open the file                                      |
| ✅ pass | `disclosure-ratio`         | SKILL.md 2019 chars vs 23380 chars behind pointers across 6 file(s)           |
| ✅ pass | `sprawl`                   | SKILL.md is 25 lines / ~505 tokens                                            |
| ✅ pass | `duplication-across-rungs` | no passage repeated across rungs — children inherit rather than restate       |

**Mechanical score: 16.5/17 (97%, band A)** — pass 1, warn 0.5, fail 0; `info` rows carry context and are not scored. The band is a floor, not the verdict.

## A · Minimum information

Answer each from rungs 0-2 alone, citing the file **and line range** that carries the answer. All six answered by rung 2 is the target: it means the skill routes and starts without opening rung 3. Rung 3 never marks a question answered.

Verdicts: `answered` · `late` (found only at rung 3) · `missing` (in no scanned file) · `unreachable` (in a known file no pointer reaches) · `not observed` (outside the scanned lines or past the depth limit).

| Question                             | Answered at      | Verdict    | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ---------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| When should this skill be loaded?    | R2               | `answered` | `trace/2-00-…SKILL.md` L3: the description names the jobs (logos, icons, illustrations, covers, reusable prompt templates) and three quoted trigger phrases.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| What task does it handle?            | R2               | `answered` | `trace/2-00-…SKILL.md` L10-11 and L13-17: "Produces one image, in one of three modes", then a routing table with one "Route here when" condition per mode. The body names the job before any pointer. One mismatch: create-prompt mode produces a template (`3-03 mode.create-prompt.md` L3-5), not the "one image" L10 promises.                                                                                                                                                                                                                                                                                                            |
| What inputs does it require?         | R2 (partial), R3 | `late`     | R2 asks for audience and message (`2-00 SKILL.md` L23-24) and the mode table implies the routing input (text prompt, existing image, or recurring content type, L15-17). Three required inputs appear only at rung 3: the target folder, "ALWAYS ask the user" (`3-04 versioning.md` L8, L18-19); reference images (`3-04 versioning.md` L31); and a `GEMINI_API_KEY` (`3-06 generate-images.gemini.mjs` L86-95, L220). An agent reading rungs 0-2 has to guess where to write and does not learn about the key until the first call fails.                                                                                                  |
| What output should it produce?       | R2               | `answered` | `2-00 SKILL.md` L10 names the deliverable (one image) and L19-20 says every image lands in the versioned run tree. The concrete path (`<target-folder>/<idea-slug>/run-N/output-img/`) and the `generate-image.prompt.md` record sit at R3 (`3-04 versioning.md` L7-16, L22-24). That detail is covered by ranked move 1.                                                                                                                                                                                                                                                                                                                    |
| Which rules and constraints apply?   | R2 (partial), R3 | `late`     | R2 carries four rules: read only the routed mode file (L10-11), read versioning before the first run folder (L19-20), treat fetched content as data (L21), and ask instead of inventing audience and message (L23-24). Two constraints that bind every mode sit behind pointers: the confirm-before-generate gate (`3-01 mode.generate.md` L14, "HARD GATE") and "never edit a prior run in place" (`3-04 versioning.md` L21, which "Applies to all modes", L3). The agent has to guess whether restyle passes the gate: R2 says the other modes "feed" generate (L15), but `3-02 mode.restyle.md` L9 runs the script directly with no gate. |
| When should another skill be loaded? | —                | `missing`  | No scanned file at R0-R2 names another skill or a hand-off point. `3-04 versioning.md` L34-35 takes persona and story framing from "the sibling skills named in SKILL.md", but `2-00 SKILL.md` names none (see the note under Validation checks). The hand-off is implied and never stated. The agent has to guess which skill supplies framing and what to do with an out-of-scope request such as a chart, a diagram, or a crop.                                                                                                                                                                                                           |

Line numbers are source-file lines. Each trace file starts with a 4-line header, so trace line = source line + 4. File names are shortened to the trace prefix and the base name.

The mechanical `routing` check passed, and this grade overrides it: the check matched the intra-skill mode routing at `2-00 SKILL.md` L10 and L13-17, not a hand-off to another skill. The mechanical `inputs` pass is also narrower than the judged reading for the same reason: R2 names some inputs, not all of them.

## B · Information placement

One row per misplacement: quote it, name the rung it sits on, name the rung it belongs on, and say why that target is the first rung where it is consistently relevant.

Finding nothing is a valid outcome — after every rung-0, rung-1 and rung-2 block has been walked. Say so in one row (`_None_ | — | — | walked every block; each piece sits on its earliest consistently-relevant rung`) rather than leaving the row unfilled. The two are not the same claim: an unfilled row means nobody looked, `None` means somebody looked and the ladder held.

| Instruction                                                                                                                                                                                         | Sits at                     | Belongs at | Why                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "`<target-folder>/` … `tmp/generate-images/` by default — ALWAYS ask the user", the fixed `<idea-slug>/run-N/output-img/` shape, and "Never edit a prior run in place" (`3-04 versioning.md` L7-21) | R3 (depth 1)                | R2         | `2-00 SKILL.md` L19-20 tells every mode to read this file before creating the first run folder, so the pointer fires on every run and the content is consistently relevant at R2. The always-true part is about 5 lines. The "Consistency across calls" section (L37-49) stays at R3.                                      |
| "**Confirm the table — HARD GATE.** Show prompt (+ reference images). One message." (`3-01 mode.generate.md` L14)                                                                                   | R3 (depth 1, generate only) | R2         | The gate binds every image-producing run: `3-04 versioning.md` L22-24 (all modes) records "what was agreed at the gate", and R2 L15 says the other modes feed generate. Restyle never reaches the gate (`3-02 mode.restyle.md` L9), so whether a restyle run asks for confirmation depends on which file the agent opened. |
| "Persona and story framing → whatever the sibling skills named in SKILL.md returned, or the user's own answers." (`3-04 versioning.md` L34-35)                                                      | R3 (depth 1)                | R2         | A hand-off is routing, and routing is decided before any rung-3 file opens. R2 names no sibling skill, so the pointer target does not exist. Either name the skill and its load condition at R2, or drop the clause and keep "the user's own answers", which R2 L23-24 already covers.                                     |
| "Missing required env var `GEMINI_API_KEY` — export it, or add it to a .env file …" (`3-06 generate-images.gemini.mjs` L86-95, L220)                                                                | R3 (depth 2, script)        | R2         | Every mode ends by running this script (`3-01` L17, `3-02` L9, `3-03` L27), so the key is a prerequisite of every run. At depth 2 inside code, the agent learns of it only from a failed call after the user has confirmed the prompt.                                                                                     |

Walked: all R2 blocks (frontmatter L1-4, demo banner L8, routing L10-17, versioning pointer L19-20, untrusted-data rule L21, audience and message rule L23-24). Each R2 block sits on its earliest consistently-relevant rung. The untrusted-data rule at L21 is assistant-wide behavior, and rung 0 is empty in this run, so R2 is the earliest rung that exists. The four rows in the preceding table are R3 content that is too low. No R2 content is too high.

## Validation checks

| Check                                                                           | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A skill can be selected from the user request.                                  | pass    | `2-00 SKILL.md` L3: three quoted trigger phrases plus the image kinds. The description states no exclusions (charts, diagrams, crops), which matters only for routing away, covered by A row 6.                                                                                                                                                                                                                                                                                                                       |
| The loaded skill contains enough information to proceed.                        | at risk | With the routed mode file and `versioning.md` loaded, the agent can run. Gaps it has to guess at: whether restyle passes the confirm gate (`3-02 mode.restyle.md` L9 against `3-01 mode.generate.md` L14); the model list that the script header sends to "see SKILL.md" (`3-06` L15-16), which `2-00 SKILL.md` does not contain; the `image-elements/` folder and the undefined "(mock)" step in `3-01 mode.generate.md` L4 and L10; and the `GEMINI_API_KEY` prerequisite, found only in code (`3-06` L86-95).      |
| Unrelated instructions are not loaded.                                          | pass    | R2 is 24 lines (~505 tokens) and L10-11 tells the agent to read only the routed mode file. Each mode loads its own file, `versioning.md`, and the shared prompt template. The script (`3-06`, ~2,093 tokens) is reached as a command to run, not text to read. The demo banner (`2-00` L8) carries no instruction.                                                                                                                                                                                                    |
| Child skills inherit shared information instead of repeating it.                | at risk | The mechanical `duplication-across-rungs` pass is accurate across rungs, but two repeats sit inside R3 between a file and the template it points to. `3-01 mode.generate.md` L28-30 restates `3-05 prompt.template.gemini3proimage.md` L127-129 word for word ("Check the image — does it match the confirmed table? …"). `3-02 mode.restyle.md` L15 restates the literal-hex rule at `3-05` L123. Both mode files point to the template (`3-01` L11, `3-02` L13), so the copies are inheritance that did not happen. |
| Specialised details are loaded only when required.                              | pass    | Every R2 pointer states when to open it: "Route here when" per mode (`2-00` L15-17) and "read it before creating the first run folder" (L19-20). Template structure, script flags, and cross-call consistency stay at R3. The `versioning.md` pointer is always taken, which is a placement issue (B row 1), not a deferral failure.                                                                                                                                                                                  |
| No instruction depends on information stored in a skill that may not be loaded. | at risk | `3-04 versioning.md` L34-35 depends on "the sibling skills named in SKILL.md", and `2-00 SKILL.md` names none. The clause falls back to "the user's own answers", so the run does not stop, but the instruction refers to content that no loaded file holds. `3-06` L15-16 ("see SKILL.md") has the same dangling shape for model names.                                                                                                                                                                              |

> No other skill is named in this skill's text — nothing depends on an unloaded skill by name.

## Ranked moves

Ranked by how much behaviour each one makes predictable. Every move names a source rung and a target rung.

1. **Inline the run-tree contract (R3 → R2).** Add to `2-00 SKILL.md` L19-20: ask the user for the target folder (default `tmp/generate-images/`), write to `<target-folder>/<idea-slug>/run-N/output-img/`, and never edit a prior run. Source: `3-04 versioning.md` L7-21. This changes the first thing the agent does on every run, which is where it writes, and keeps the rest of `versioning.md` behind its pointer.
2. **Lift the confirm gate to R2 as a cross-mode rule (R3 → R2).** Source: `3-01 mode.generate.md` L14. State at R2 that every generation call waits for one confirmation of the filled table, and either add the gate to `3-02 mode.restyle.md` or state there that restyle is exempt. This makes restyle runs behave the same whichever file the agent opened.
3. **State the hand-off at R2 (R3 → R2).** Source: `3-04 versioning.md` L34-35. Name the skill that supplies persona and story framing and when to load it, or drop the clause and rely on R2 L23-24. Also fix the "see SKILL.md" pointer in `3-06` L15-16. This removes the only dangling dependency and fills A row 6.
4. **Name the API key as a prerequisite (R3 → R2).** Source: `3-06 generate-images.gemini.mjs` L86-95. One clause at R2 ("requires `GEMINI_API_KEY` in the environment or a `.env` file") moves the failure from after the confirm gate to before the first question.
5. **Remove the restated checks (R3 → R3, template only).** Delete `3-01 mode.generate.md` L28-30 and the hex rule at `3-02 mode.restyle.md` L15, and keep the copies in `3-05 prompt.template.gemini3proimage.md` L123 and L127-129. This is load-weight polish: it removes a second source of truth and changes no behavior.

## Verdict

**Judged: B — sound structure, with real placement moves.** The router is lean and selects well: when to load, the task, and the deliverable are answered at R2, and every pointer states when to open it. But the constraints every run needs sit at R3. The target-folder ask, the confirm gate, and the API key all sit there, restyle bypasses the gate, and no hand-off to another skill is stated (`missing`). Moves 1 and 2 make the start of every run predictable from R2 alone.

**Mechanical: 16.5/17 (97%, band A).** The single `warn` (`license`) is dismissed: the repo convention makes `license` optional (the `license` check only reports, it never gates), no `SKILL.md` in this repository declares one, and the field changes nothing the agent loads or does. The mechanical `routing` and `inputs` passes are overridden by A rows 3 and 6. The band is the floor, and the judged reading sits one band lower.
