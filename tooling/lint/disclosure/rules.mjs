// rules — every mechanical check, as one registry.
//
// The single source for both consumers: the evaluator renders these as the
// report's mechanical-checks table, and tooling/lint runs them over every skill
// as a gate. Neither owns a copy, so a gate finding and a report row cannot
// disagree.
//
// Statuses carry the severity: `fail` is a hard defect and fails the gate, `warn`
// is worth judging, `info` describes the run and is never scored.
//
// Kept inside the skill so the skill stays self-contained when installed alone.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

import { bodyOf, rel } from "./graph.mjs";

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// The skill root's own shape. Every folder at the root declares a role, which is
// what makes the path itself say which rung its contents sit on.
const ROLE_DIRS = new Set(["references", "scripts", "assets", "examples"]);
const ROLE_ALIASES = {
  samples: "examples",
  docs: "references",
  bin: "scripts",
};
// Files allowed loose at a root — conventions in their own right.
const ROOT_FILES = new Set([
  "SKILL.md",
  "README.md",
  "AGENTS.md",
  "LICENSE",
  "eval.yaml",
]);
const IGNORED_ROOT_FILES = new Set([".DS_Store", ".gitkeep"]);
const SKIP_ROOT_DIRS = new Set(["node_modules", "tmp", "dist", ".git"]);

const CUES = {
  routing: /\bskill\b|hand off|hand back|invoke|instead of|routes? to/i,
  inputs:
    /\binputs?\b|\brequire[ds]?\b|ask the user|argument|\bpass(es|ed)?\b|<[a-z-]+>/i,
  output:
    /deliverable|\boutputs?\b|produces?|\bsaves?\b|\bwrite[s]? (it|the|to)\b|report/i,
  trigger:
    /trigger|use when|use this (skill )?when|when the user|asks for|mentions/i,
  completion: /done when|until|every |all |each /i,
};

// ── per-file predicates ──────────────────────────────────────────────────────
// Each returns data, not a verdict. checks() turns them into report rows; the
// markdownlint rules in tooling/lint/rules turn them into located diagnostics.
// One definition, two hosts — which is what keeps a rule and a report in step.

// Does a model-invoked description say *when* to fire, not just what it is?
const hasTriggerPhrasing = (description) =>
  CUES.trigger.test(description ?? "");

// Does the body name its inputs / output / hand-off?
const bodyNames = (kind, body) => CUES[kind].test(body);

// Ordered steps that do not end on something checkable.
function vagueSteps(body) {
  const blocks = [];
  const lines = body.split(/\r?\n/);
  let current = null;
  let section = "";
  lines.forEach((line, idx) => {
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const m = line.match(/^(\d+)\.\s+(.*)$/);
    if (heading) {
      if (current) blocks.push(current);
      current = null;
      section = heading[1].trim();
    } else if (m) {
      if (current) blocks.push(current);
      current = { n: m[1], line: idx + 1, section, text: m[2] };
    } else if (current) {
      current.text += "\n" + line;
    }
  });
  if (current) blocks.push(current);
  return { blocks, vague: blocks.filter((b) => !CUES.completion.test(b.text)) };
}

// Over the lean bar for a file that loads every turn.
const SPRAWL_CHARS = 20000;
const SPRAWL_LINES = 400;
const isSprawling = (chars, lines) =>
  chars > SPRAWL_CHARS || lines > SPRAWL_LINES;

function checks(trace, fm, skillDir) {
  const out = [];
  const shorten = trace.shorten ?? String;
  // A check yields a summary (what the report's table row says) and, where the
  // model knows them, one diagnostic per occurrence: `{ file, line, message }`.
  // The summary is prose for a reader; the diagnostics are what tooling consumes.
  const push = (id, status, message, diagnostics = []) =>
    out.push({
      id,
      status,
      message: shorten(message),
      diagnostics: diagnostics.map((d) => ({
        ...d,
        message: shorten(d.message),
      })),
    });
  const skillFile = rel(join(skillDir, "SKILL.md"));
  const taskBody = bodyOf(trace.task.text);
  const specialised = trace.entries.filter((e) => e.rung === "specialised");
  const specChars = specialised.reduce((n, e) => n + e.chars, 0);

  // A — can the skill be selected and executed from what it carries?
  const fmProblems = [];
  if (!fm) fmProblems.push("no YAML frontmatter");
  else {
    if (!fm.name) fmProblems.push('missing "name"');
    else if (!KEBAB.test(fm.name))
      fmProblems.push(`name "${fm.name}" is not kebab-case`);
    else if (fm.name !== basename(skillDir))
      fmProblems.push(`name "${fm.name}" ≠ directory "${basename(skillDir)}"`);
    if (!fm.description) fmProblems.push('missing "description"');
    else if (fm.description.length < 20)
      fmProblems.push(
        "description is too short to be a real trigger (<20 chars)",
      );
  }
  push(
    "frontmatter",
    fmProblems.length ? "fail" : "pass",
    fmProblems.length
      ? fmProblems.join("; ")
      : "name matches the directory and a description is present",
    fmProblems.map((m) => ({ file: skillFile, line: null, message: m })),
  );
  // The skill root's entry list: role folders only, conventional files only.
  {
    const aliases = [];
    const unknownDirs = [];
    const strays = [];
    for (const e of readdirSync(skillDir, { withFileTypes: true })) {
      if (SKIP_ROOT_DIRS.has(e.name)) continue;
      const where = rel(join(skillDir, e.name));
      if (e.isDirectory()) {
        if (ROLE_ALIASES[e.name])
          aliases.push({
            file: where,
            line: null,
            message: `use "${ROLE_ALIASES[e.name]}/" instead`,
          });
        else if (!ROLE_DIRS.has(e.name))
          unknownDirs.push({
            file: where,
            line: null,
            message: `not a role folder (${[...ROLE_DIRS].join(", ")})`,
          });
      } else if (!ROOT_FILES.has(e.name) && !IGNORED_ROOT_FILES.has(e.name)) {
        strays.push({
          file: where,
          line: null,
          message: "move under references/, scripts/, assets/ or examples/",
        });
      }
    }
    for (const [id, diags, ok] of [
      ["role-alias", aliases, "no role folder uses a rejected synonym"],
      [
        "unknown-role-dir",
        unknownDirs,
        "every folder at the root declares a role",
      ],
      [
        "stray-at-skill-root",
        strays,
        "only conventional files sit loose at the root",
      ],
    ]) {
      push(
        id,
        diags.length ? "warn" : "pass",
        diags.length
          ? diags.map((d) => `${d.file}: ${d.message}`).join("; ")
          : ok,
        diags,
      );
    }
  }

  // `license` is optional by repo convention, so its absence is worth naming, not failing.
  push(
    "license",
    fm?.license ? "pass" : "warn",
    fm?.license
      ? `license: ${fm.license}`
      : 'no "license" in frontmatter — the repo convention states one where it matters',
  );

  const userInvoked = /^true$/i.test(fm?.["disable-model-invocation"] ?? "");
  push(
    "invocation",
    "info",
    userInvoked
      ? "user-invoked (disable-model-invocation: true) — zero context load, only a human can reach it"
      : "model-invoked — description sits in the window every turn",
  );

  const desc = fm?.description ?? "";
  if (userInvoked) {
    push(
      "description-shape",
      desc.length <= 220 ? "pass" : "warn",
      `user-invoked description is ${desc.length} chars — a human-facing one-liner wants ≤220`,
    );
  } else {
    push(
      "triggers",
      hasTriggerPhrasing(desc) ? "pass" : "fail",
      hasTriggerPhrasing(desc)
        ? `description carries trigger phrasing (${desc.length} chars)`
        : "model-invoked description states identity but no trigger — the agent cannot tell when to fire it",
    );
  }

  for (const [id, label] of [
    ["inputs", "what the skill needs before it can run"],
    ["output", "the deliverable it produces"],
    ["routing", "when to load another skill instead"],
  ]) {
    push(
      id,
      bodyNames(id, taskBody) ? "pass" : "warn",
      bodyNames(id, taskBody)
        ? `SKILL.md names ${label}`
        : `SKILL.md never names ${label} — check whether the agent could proceed without it`,
    );
  }

  // Completion criteria: every ordered step should end on something checkable.
  const { blocks: stepBlocks, vague } = vagueSteps(taskBody);
  const label = (s) =>
    `${s.section ? `${s.section} ` : ""}step ${s.n} (SKILL.md:${s.line})`;
  if (stepBlocks.length === 0) {
    push(
      "completion-criteria",
      "info",
      "no ordered steps — all-reference skill, graded on its rules instead",
    );
  } else {
    push(
      "completion-criteria",
      vague.length === 0 ? "pass" : "warn",
      `${stepBlocks.length - vague.length}/${stepBlocks.length} steps carry a done-when cue` +
        (vague.length
          ? ` — read and judge: ${vague.map(label).join(", ")}`
          : ""),
      vague.map((v) => ({
        file: skillFile,
        line: v.line,
        message: `step ${v.n}${v.section ? ` of "${v.section}"` : ""} does not end on something checkable`,
      })),
    );
  }

  // B — placement and disclosure.
  push(
    "pointers-resolve",
    trace.brokenPointers.length ? "fail" : "pass",
    trace.brokenPointers.length
      ? trace.brokenPointers
          .map(
            (b) =>
              `${b.from}:${b.line} → ${b.target} (missing${b.kind === "mention" ? "; sibling asset named in prose" : ""})`,
          )
          .join("; ")
      : `${trace.pointerGraph.length} pointers all resolve, and every named asset exists`,
    trace.brokenPointers.map((b) => ({
      file: b.from,
      line: b.line || null,
      message: `pointer target "${b.target}" does not exist${b.kind === "mention" ? " (sibling asset named in prose)" : ""}`,
    })),
  );

  push(
    "unreachable",
    trace.unreachable.length ? "warn" : "pass",
    trace.unreachable.length
      ? `no pointer reaches these, so they are outside the loading path whatever they contain: ${trace.unreachable.join(", ")}`
      : "every shipped file is reachable through a pointer",
    trace.unreachable.map((f) => ({
      file: f,
      line: null,
      message: "no pointer reaches this file",
    })),
  );

  push(
    "anchors-resolve",
    trace.anchorMisses.length ? "warn" : "pass",
    trace.anchorMisses.length
      ? `section pointer names a heading the file does not contain, so it scopes nothing: ${trace.anchorMisses
          .map((a) => `${a.file}#${a.anchor}`)
          .join(", ")}`
      : "every section pointer resolves to a heading",
    trace.anchorMisses.map((a) => ({
      file: a.file,
      line: null,
      message: `no heading matches "#${a.anchor}"`,
    })),
  );

  // Only a skill that ships a report template has this contract.
  const tpl = join(skillDir, "assets", "report.template.md");
  if (existsSync(tpl)) {
    const problems = templateProblems(readFileSync(tpl, "utf8"));
    push(
      "report-template",
      problems.length ? "fail" : "pass",
      problems.length
        ? `${rel(tpl)}: ${problems.join("; ")}`
        : `${REPORT_MARKERS.length} markers all present, none unfillable`,
      problems.map((m) => ({ file: rel(tpl), line: null, message: m })),
    );
  }

  push(
    "pointer-cycles",
    trace.cycles.length ? "warn" : "pass",
    trace.cycles.length
      ? `pointer chain loops back on itself, so the second visit loads nothing new: ${trace.cycles
          .map((c) => (typeof c === "string" ? c : `${c.from} → ${c.to}`))
          .join(", ")}`
      : "no pointer cycles",
    trace.cycles.map((c) => ({
      file: typeof c === "string" ? c : c.from,
      line: null,
      message: "pointer chain loops back on itself",
    })),
  );

  const partial = trace.entries.filter((e) => e.scan.reason);
  push(
    "scan-scope",
    "info",
    `${trace.entries.length - partial.length} file(s) scanned whole, ${partial.length} scanned as a named section; pointer depth limit ${trace.maxDepth}` +
      (trace.depthCut.length
        ? `; ${trace.depthCut.length} pointer(s) not followed at the limit — their targets are not observed`
        : "") +
      (trace.cycles.length
        ? `; ${trace.cycles.length} pointer cycle(s) recorded without re-scanning`
        : ""),
  );

  // Does each pointer's wording say *when* to open it? One line carrying a glob that expands to
  // several files is one pointer to judge, so the lines are deduped.
  const taskPointerLines = [
    ...new Set(
      trace.pointerGraph
        .filter(
          (p) =>
            p.from === rel(join(skillDir, "SKILL.md")) &&
            p.line > 0 &&
            p.kind === "link",
        )
        .map((p) => p.line),
    ),
  ];
  const bodyLines = trace.task.text.split(/\r?\n/);
  const uncued = [
    ...new Set(
      taskPointerLines.filter((n) => {
        const line = bodyLines[n - 1] ?? "";
        // A table row states the condition in its first cell ("| Palette, type scale | [file] |").
        if (/^\s*\|/.test(line)) {
          const firstCell = line.split("|")[1] ?? "";
          if (firstCell.replace(/[*`\s-]/g, "").length >= 3) return false;
        }
        // A gloss can trail onto the following line, so the window runs one past the pointer.
        const context = bodyLines.slice(Math.max(0, n - 3), n + 1).join(" ");
        // A cue is a word or a gloss separator that ties the file to an occasion. Generic
        // connectives ("for", "see", ":") are left out — they mark a mention, not a condition.
        return !/\bwhen\b|\bif\b|\bbefore\b|\bafter\b|\bonly\b|\(Mode|\bmode\b|—|→|->/i.test(
          context,
        );
      }),
    ),
  ];
  if (taskPointerLines.length === 0) {
    push(
      "pointer-conditions",
      "info",
      "SKILL.md holds no pointers — nothing disclosed",
    );
  } else {
    push(
      "pointer-conditions",
      uncued.length === 0
        ? "pass"
        : uncued.length <= taskPointerLines.length * 0.2
          ? "warn"
          : "fail",
      `${taskPointerLines.length - uncued.length}/${taskPointerLines.length} pointers state when to open the file` +
        (uncued.length
          ? ` — bare at SKILL.md line(s) ${uncued.join(", ")}`
          : ""),
      uncued.map((n) => ({
        file: skillFile,
        line: n,
        message: "pointer does not say when to open the file",
      })),
    );
  }

  push(
    "disclosure-ratio",
    trace.task.chars > 12000 && specChars < trace.task.chars ? "warn" : "pass",
    `SKILL.md ${trace.task.chars} chars vs ${specChars} chars behind pointers across ${specialised.length} file(s)`,
    trace.task.chars > 12000 && specChars < trace.task.chars
      ? [
          {
            file: skillFile,
            line: null,
            message: `${trace.task.chars} chars inline vs ${specChars} behind pointers`,
          },
        ]
      : [],
  );

  push(
    "sprawl",
    isSprawling(trace.task.chars, trace.task.lines) ? "warn" : "pass",
    `SKILL.md is ${trace.task.lines} lines / ~${Math.round(trace.task.chars / 4)} tokens` +
      (isSprawling(trace.task.chars, trace.task.lines)
        ? " — over the lean bar; look for a branch or reference to disclose"
        : ""),
    isSprawling(trace.task.chars, trace.task.lines)
      ? [
          {
            file: skillFile,
            line: null,
            message: `${trace.task.lines} lines / ${trace.task.chars} chars — over the lean bar`,
          },
        ]
      : [],
  );

  // Duplication. Across rungs it is a ladder defect — a child restating what the parent already
  // carries. Among siblings on one rung it is weaker evidence (shared template boilerplate reads
  // the same way), so it is reported for judgement rather than scored.
  const sentences = new Map();
  for (const e of trace.entries) {
    if (!e.text) continue;
    for (const raw of bodyOf(e.text).split(/(?<=[.!?])\s+|\r?\n{2,}/)) {
      const norm = raw
        .toLowerCase()
        .replace(/[*_`>#[\]()]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (norm.length < 60) continue;
      if (!sentences.has(norm)) sentences.set(norm, new Map());
      sentences.get(norm).set(e.path, e.rung);
    }
  }
  const dupes = [...sentences.entries()].filter(([, files]) => files.size > 1);
  const crossRung = dupes.filter(
    ([, files]) => new Set(files.values()).size > 1,
  );
  const sameRung = dupes.filter(
    ([, files]) => new Set(files.values()).size === 1,
  );
  const quote = ([text, files]) =>
    `"${text.slice(0, 70)}…" in ${[...files.keys()].join(" + ")}`;
  push(
    "duplication-across-rungs",
    crossRung.length ? "warn" : "pass",
    crossRung.length
      ? `${crossRung.length} passage(s) carried on two rungs at once, e.g. ${quote(crossRung[0])}`
      : "no passage repeated across rungs — children inherit rather than restate",
    crossRung.map(([text, files]) => ({
      file: [...files.keys()][0],
      line: null,
      message: `also carried on rung ${[...new Set(files.values())].join(" + ")}: "${text.slice(0, 60)}…"`,
    })),
  );
  if (sameRung.length) {
    push(
      "duplication-siblings",
      "info",
      `${sameRung.length} passage(s) repeated between files on the same rung, e.g. ${quote(sameRung[0])} — judge whether this is template boilerplate or a rule that wants promoting`,
    );
  }

  return { findings: out, stepBlocks, specChars };
}

function crossSkillMentions(trace, skillDir, allSkillDirs) {
  const names = allSkillDirs
    .map((d) => basename(d))
    .filter((n) => n !== basename(skillDir));
  const hits = [];
  for (const e of trace.entries) {
    if (e.rung === "general" || e.rung === "domain" || !e.text) continue;
    for (const n of names) {
      if (new RegExp(`\\b${n}\\b`).test(e.text))
        hits.push({ file: e.path, skill: n });
    }
  }
  return hits;
}

function score(findings) {
  const graded = findings.filter((f) => f.status !== "info");
  const points = graded.reduce(
    (n, f) => n + (f.status === "pass" ? 1 : f.status === "warn" ? 0.5 : 0),
    0,
  );
  const ratio = graded.length ? points / graded.length : 0;
  const band =
    ratio >= 0.9 ? "A" : ratio >= 0.75 ? "B" : ratio >= 0.6 ? "C" : "D";
  return { points, total: graded.length, ratio, band };
}

// What each check decides, for docs and for reading the table. Keyed by the id
// the checks push, so this map is the registry's data half.
const RULE_DESCRIPTIONS = {
  frontmatter: "name matches the directory and a description is present",
  license: "frontmatter states a license where the repo convention wants one",
  invocation: "how the skill is reached — model-invoked or user-invoked",
  "description-shape":
    "a user-invoked description stays a human-facing one-liner",
  triggers:
    "a model-invoked description says when to fire, not just what it is",
  inputs: "SKILL.md names what it needs before it can run",
  output: "SKILL.md names the deliverable it produces",
  routing: "SKILL.md names when to load another skill instead",
  "completion-criteria": "every ordered step ends on something checkable",
  "pointers-resolve":
    "every pointer resolves and every named asset exists — a dead pointer truncates the load path silently",
  unreachable:
    "every shipped file is reachable through a pointer, or it is outside the load path",
  "anchors-resolve":
    "every section pointer resolves to a heading, or it scopes nothing",
  "scan-scope": "what was scanned whole, what by section, and what was cut",
  "pointer-conditions": "each pointer's wording says when to open the file",
  "disclosure-ratio":
    "a large SKILL.md keeps more behind pointers than it carries inline",
  sprawl: "SKILL.md stays lean enough to load every turn",
  "duplication-across-rungs":
    "no passage is carried on two rungs at once — children inherit rather than restate",
  "duplication-siblings":
    "passages repeated between files on one rung, for judgement",
  "role-alias":
    "no folder at the skill root uses a rejected synonym for a role",
  "unknown-role-dir":
    "every folder at the skill root is one of the four role folders",
  "stray-at-skill-root":
    "only SKILL.md, README.md and the other conventions sit loose at the root",
};

// The markers the reporter fills. Data, so the template contract is checkable
// without rendering a report — see the `report-template` check.
const REPORT_MARKERS = [
  "STATUS",
  "NAME",
  "SKILL_PATH",
  "INVOCATION",
  "RUN",
  "TRACE_DIR",
  "FILE_COUNT",
  "ALWAYS_TOKENS",
  "DEFERRED_TOKENS",
  "TRACE_ROWS",
  "PARTIAL_SCANS",
  "NOT_OBSERVED",
  "CYCLES",
  "GENERAL_MISSING",
  "PATH_MAP",
  "POINTER_GRAPH",
  "REACHED_ASSETS",
  "CHECK_ROWS",
  "SCORE",
  "PERCENT",
  "BAND",
  "CROSS_SKILL",
];

// Leading comment blocks — the how-to-use header and any lint directive — are
// stripped before substitution, so the header's own list of markers is not a use.
const templateBody = (text) => text.replace(/^(?:<!--[\s\S]*?-->\s*)+/, "");

// Every marker the reporter fills must exist in the template, and the template
// may carry no marker the reporter cannot fill. Checked from the file alone, so a
// template edited into a broken state is caught by the gate rather than by the
// next person who runs a rating.
function templateProblems(text) {
  const body = templateBody(text);
  const present = new Set(
    [...body.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1]),
  );
  const problems = [];
  const missing = REPORT_MARKERS.filter((k) => !present.has(k));
  const unknown = [...present].filter((k) => !REPORT_MARKERS.includes(k));
  if (missing.length)
    problems.push(
      `no marker to fill: ${missing.map((k) => `{{${k}}}`).join(", ")}`,
    );
  if (unknown.length)
    problems.push(
      `marker(s) the script cannot fill: ${unknown.map((k) => `{{${k}}}`).join(", ")}`,
    );
  return problems;
}

// Which checks may fail a build. A gate has to be right every time, so only the
// checks that decide from a fact qualify: the frontmatter contract and pointer
// resolution. The rest read prose with a keyword regex — `triggers` and
// `pointer-conditions` can both return `fail` on a skill whose wording is fine,
// so they report for judgement and never gate. This is a policy list, not a
// second implementation: the computation stays shared.
const GATING_CHECKS = new Set([
  "frontmatter",
  "pointers-resolve",
  "report-template",
]);

export {
  GATING_CHECKS,
  bodyNames,
  hasTriggerPhrasing,
  isSprawling,
  vagueSteps,
  RULE_DESCRIPTIONS,
  checks,
  crossSkillMentions,
  score,
  templateBody,
};
