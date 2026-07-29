#!/usr/bin/env node
// skill-progressive-disclosure — trace what text a skill loads at each rung of the
// disclosure ladder, run the mechanical checks over that trace, and scaffold the rating report.
//
//   node projects/skills/meta/skill-progressive-disclosure/scripts/skill-progressive-disclosure.mjs <skill-name-or-path> [--out <dir>]
//
// Writes tmp/skill-progressive-disclosure/<name>-<YYYYMMDD-HHMMSS>/ containing:
//   trace/…      the actual text loaded, one file per source, named by rung + load order
//   trace.json   machine-readable trace + findings
//   report.md    the rating: mechanical checks scored, judgement rows left as TBD
//
// The disclosure model lives in ./graph.mjs — this file is the checks, the score,
// and the report.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_MAX_DEPTH,
  SkillError,
  ROOT,
  RUNG_NO,
  fail,
  findSkillDirs,
  parseFrontmatter,
  rel,
  resolveTarget,
  traceSkill,
} from "./graph.mjs";
import { checkLine, checkTable } from "./format.mjs";
import { checks, crossSkillMentions, score, templateBody } from "./rules.mjs";

// ── report ───────────────────────────────────────────────────────────────────

// The report's wording, order, and judged tables live in the template, not here — this only
// fills markers, so editing the template changes the report without touching this script.
const TEMPLATE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "assets",
  "report.template.md",
);

// Substitution only. Whether the template and the marker list agree is the
// `report-template` check's job, in rules.mjs — it runs on every skill in the
// lint, not just when a report happens to be rendered.
function fillTemplate(values) {
  let text = templateBody(readFileSync(TEMPLATE, "utf8"));
  for (const [key, value] of Object.entries(values)) {
    text = text.split(`{{${key}}}`).join(String(value));
  }
  // An optional section that renders empty leaves a blank line behind; collapse the gap.
  return text.replace(/\n{3,}/g, "\n\n");
}

// Assets reached through a folder pointer are reported as the folder — the same convention the
// skills themselves follow, since generated example filenames churn while the folder does not.
// Where the folder carries a README, that index is what a reader should open.
function assetFolders(assets, entries, short) {
  if (!assets.length) return "";
  const byDir = new Map();
  for (const a of assets) {
    byDir.set(a.dir, (byDir.get(a.dir) ?? 0) + 1);
  }
  const rows = [...byDir]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dir, count]) => {
      // Whichever scanned .md sits in the folder is its index — usually a README, sometimes the
      // template or subject doc whose own tables describe the assets beside it.
      const docs = entries
        .filter((e) => dirname(e.path) === dir && e.path.endsWith(".md"))
        .map((e) => basename(e.path))
        .sort((a, b) => (a === "README.md" ? -1 : b === "README.md" ? 1 : 0));
      const index = docs.length
        ? `, described by \`${docs[0]}\``
        : ", with no scanned file describing them";
      return `> - \`${short(dir)}/\` — ${count} ${count === 1 ? "file" : "files"}${index}`;
    });
  return [
    "> Assets reached through a folder pointer, traced at folder level rather than file by file:",
    ...rows,
  ].join("\n");
}

// The path map answers "when does this file become reachable?" — nodes banded by pointer depth,
// so the diagram reads as the disclosure ladder rather than as a file tree. Leaf assets collapse
// into one node per folder: their names churn, their reachability does not.
const DEPTH_BANDS = [
  "Depth 0 · Entry",
  "Depth 1 · Direct references",
  "Depth 2 · Shared resources",
  "Depth 3+ · Specialised assets",
];

function buildPathMap(trace) {
  const nodes = new Map(); // id → { label, band }
  const idOf = new Map(); // path → node id
  const ids = new Map(); // seed → short id, so the diagram stays readable
  const nodeId = (seed) => {
    if (!ids.has(seed)) ids.set(seed, `n${ids.size + 1}`);
    return ids.get(seed);
  };
  const band = (depth) => Math.min(depth, DEPTH_BANDS.length - 1);

  const addNode = (id, label, depth) => {
    if (!nodes.has(id)) nodes.set(id, { label, band: band(depth) });
    return id;
  };

  // Scanned text files are their own nodes; non-text leaves group by folder.
  const assetGroups = new Map(); // dir → { count, depth }
  for (const e of trace.entries) {
    if (e.rung === "general" || e.rung === "domain") continue;
    if (e.binary) {
      const dir = dirname(e.path);
      const g = assetGroups.get(dir) ?? { count: 0, depth: e.depth };
      assetGroups.set(dir, {
        count: g.count + 1,
        depth: Math.min(g.depth, e.depth),
      });
      continue;
    }
    const id = nodeId(e.path);
    addNode(id, basename(e.path), e.depth);
    idOf.set(e.path, id);
  }
  for (const a of trace.reachedAssets) {
    const g = assetGroups.get(a.dir) ?? { count: 0, depth: a.depth };
    assetGroups.set(a.dir, {
      count: g.count + 1,
      depth: Math.min(g.depth, a.depth),
    });
  }
  for (const [dir, g] of assetGroups) {
    const id = addNode(
      nodeId(`assets_${dir}`),
      `${g.count} file${g.count === 1 ? "" : "s"} in ${basename(dir)}/`,
      g.depth,
    );
    idOf.set(dir, id); // a folder pointer lands on the group
    idOf.set(dir + "/", id);
    for (const e of trace.entries)
      if (e.binary && dirname(e.path) === dir) idOf.set(e.path, id);
    for (const a of trace.reachedAssets)
      if (a.dir === dir) idOf.set(a.path, id);
  }

  const edges = new Set();
  for (const p of trace.pointerGraph) {
    const from = idOf.get(p.from);
    const to = idOf.get(p.to);
    if (!from || !to || from === to) continue;
    edges.add(`  ${from} --> ${to}`);
  }
  // A folder pointer lands on the asset group, but the folder's own .md files are reached by the
  // same edge — without this they would hang in the diagram with nothing pointing at them.
  for (const e of trace.entries) {
    if (e.reach.kind !== "folder") continue;
    const from = idOf.get(e.reach.fromPath);
    const to = idOf.get(e.path);
    if (from && to && from !== to) edges.add(`  ${from} --> ${to}`);
  }

  const bands = DEPTH_BANDS.map((title, i) => {
    const members = [...nodes].filter(([, n]) => n.band === i);
    if (!members.length) return "";
    return [
      `  subgraph D${i}["${title}"]`,
      ...members.map(([id, n]) => `    ${id}["${n.label}"]`),
      "  end",
    ].join("\n");
  }).filter(Boolean);

  return ["```mermaid", "flowchart TB", ...bands, ...edges, "```"].join("\n");
}

function renderReport({
  name,
  skillDir,
  outDir,
  stamp,
  trace,
  fm,
  result,
  cross,
}) {
  // The shortener travels with the model, so every path in the report is
  // shortened against this skill's prefix and no other.
  const short = trace.shorten;
  const s = score(result.findings);

  // How the file entered the load path, in R-notation: `pointer at R2 SKILL.md:20`.
  const reachOf = (e) => {
    const r = e.reach;
    if (r.kind === "always") return "always loaded";
    if (r.kind === "ancestor") return "ancestor";
    if (r.kind === "target") return "target";
    if (r.kind === "folder")
      return `folder \`${short(r.folder)}\` at R${r.fromRung} ${short(r.fromPath)}:${r.line}`;
    return `pointer at R${r.fromRung} ${short(r.fromPath)}:${r.line}`;
  };

  const traceRows = trace.entries.map((e) => {
    const scanned = e.binary
      ? "not text"
      : `L${e.scan.from}–${e.scan.to} of ${e.totalLines}`;
    return `| R${RUNG_NO[e.rung]} | \`${short(e.path)}\` | ${e.depth} | ${scanned} | ~${e.tokens} | ${reachOf(e)} |`;
  });

  const partialScans = trace.entries
    .filter((e) => e.scan.reason)
    .map(
      (e) =>
        `> - \`${short(e.path)}\` L${e.scan.from}–${e.scan.to} of ${e.totalLines} — ${e.scan.reason}. Everything outside that range is **not observed**, not missing.`,
    );

  const always = trace.entries
    .filter((e) => e.rung !== "specialised")
    .reduce((n, e) => n + e.tokens, 0);

  return fillTemplate({
    // The script fills the mechanical half only. Say so at the top, so a scaffold is never read as
    // a finding of "nothing wrong" — grading replaces this line with the graded one.
    // Deliberately does NOT quote the graded banner: a scaffold containing the graded wording
    // makes every status grep match, which is the one thing this line exists to prevent.
    STATUS:
      "> ⚠️ **Ungraded scaffold.** The scan scope, path map and mechanical checks below are complete. " +
      "Sections A, B, Validation checks, Ranked moves and Verdict read `TBD` because nobody has judged them yet — " +
      "that is *not looked at*, not *nothing found*. Grading replaces this whole banner; the wording is in step 7 of the skill.",
    NAME: name,
    SKILL_PATH: rel(join(skillDir, "SKILL.md")),
    INVOCATION: /^true$/i.test(fm?.["disable-model-invocation"] ?? "")
      ? "user-invoked"
      : "model-invoked",
    RUN: stamp,
    TRACE_DIR: rel(join(outDir, "trace")),
    FILE_COUNT: trace.entries.length,
    ALWAYS_TOKENS: always,
    DEFERRED_TOKENS: Math.round(result.specChars / 4),
    TRACE_ROWS: traceRows.join("\n"),
    PARTIAL_SCANS: partialScans.length
      ? [
          "> Scanned as a named section rather than whole:",
          ...partialScans,
        ].join("\n")
      : "",
    NOT_OBSERVED: trace.depthCut.length
      ? [
          `> Not observed — pointers left unfollowed at the depth limit of ${trace.maxDepth} (raise it with \`--max-depth\`):`,
          ...trace.depthCut.map(
            (d) =>
              `> - \`${short(d.to)}\` via \`${short(d.from)}\`:${d.line} at depth ${d.depth}`,
          ),
        ].join("\n")
      : `> Nothing was cut by the depth limit of ${trace.maxDepth} — the whole pointer graph was followed.`,
    CYCLES: [
      trace.cycles.length
        ? [
            "> Pointer cycles — an edge back to a file already on its own chain, recorded and not re-scanned:",
            ...trace.cycles.map(
              (c) => `> - \`${short(c.from)}\`:${c.line} → \`${short(c.to)}\``,
            ),
          ].join("\n")
        : "",
      trace.revisits.length
        ? `> ${trace.revisits.length} further edge(s) converge on files already scanned from another branch — counted once, listed in the graph above.`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    GENERAL_MISSING: trace.generalMissing.length
      ? `> Absent general-instruction sources (nothing loads at rung 0 from them): ${trace.generalMissing
          .map((p) => `\`${p}\``)
          .join(", ")}`
      : "",
    PATH_MAP: trace.pointerGraph.length
      ? buildPathMap(trace)
      : "_No pointers — the skill is a single file._",
    POINTER_GRAPH: trace.pointerGraph.length
      ? trace.pointerGraph
          .map(
            (p) =>
              `- \`${short(p.from)}\`:${p.line} → \`${short(p.to)}\`${p.anchor ? ` (section \`#${p.anchor}\`)` : ""}${p.revisit ? " _(already scanned)_" : ""}`,
          )
          .join("\n")
      : "_No pointers — the skill is a single file._",
    REACHED_ASSETS: assetFolders(trace.reachedAssets, trace.entries, short),
    CHECK_ROWS: checkTable(result.findings),
    SCORE: `${s.points}/${s.total}`,
    PERCENT: (s.ratio * 100).toFixed(0),
    BAND: s.band,
    CROSS_SKILL: cross.length
      ? `> Cross-skill mentions found — confirm none of these carry information this skill needs but may not have loaded:\n${[
          ...new Set(
            cross.map(
              (c) => `> - \`${c.skill}\` mentioned in \`${short(c.file)}\``,
            ),
          ),
        ].join("\n")}`
      : "> No other skill is named in this skill's text — nothing depends on an unloaded skill by name.",
  });
}

// ── main ─────────────────────────────────────────────────────────────────────

// A SkillError is a message for the user, not a crash — print it and exit 1.
process.on("uncaughtException", (err) => {
  if (err instanceof SkillError) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }
  throw err;
});

const argv = process.argv.slice(2);
const target = argv.find((a) => !a.startsWith("--"));
if (!target) {
  fail(
    "usage: node skills/meta/skill-progressive-disclosure/scripts/skill-progressive-disclosure.mjs <skill-name-or-path> [--out <dir>] [--max-depth=<n>]",
  );
}
const outFlag = argv.indexOf("--out");
const depthArg = argv.find((a) => a.startsWith("--max-depth"));
const maxDepth = depthArg
  ? Number(depthArg.split("=")[1] ?? argv[argv.indexOf(depthArg) + 1])
  : DEFAULT_MAX_DEPTH;
if (!Number.isInteger(maxDepth) || maxDepth < 1) {
  fail(`--max-depth must be a positive integer, got "${maxDepth}"`);
}

const allSkillDirs = findSkillDirs();
const skillDir = resolveTarget(target, allSkillDirs);
const name = basename(skillDir);

const now = new Date();
const p2 = (n) => String(n).padStart(2, "0");
const stampCompact = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;

const outDir =
  outFlag !== -1 && argv[outFlag + 1]
    ? resolve(ROOT, argv[outFlag + 1])
    : join(
        ROOT,
        "tmp",
        "skill-progressive-disclosure",
        `${name}-${stampCompact}`,
      );

const trace = traceSkill(skillDir, maxDepth);
const fm = parseFrontmatter(trace.task.text);
const result = checks(trace, fm, skillDir);
const cross = crossSkillMentions(trace, skillDir, allSkillDirs);

// Write the trace: one file per source, prefixed by rung and load order. Each file holds exactly
// the lines that were scanned, so the trace is the evidence the grade is allowed to rest on.
const traceDir = join(outDir, "trace");
mkdirSync(traceDir, { recursive: true });
trace.entries.forEach((e, i) => {
  const flat = e.path.replace(/[/\\]/g, "__");
  // A non-text asset gets a `.txt` stand-in, so nothing in trace/ pretends to be a real image.
  const file = join(
    traceDir,
    `${RUNG_NO[e.rung]}-${p2(i)}-${flat}${e.binary ? ".txt" : ""}`,
  );
  const reach =
    e.reach.kind === "pointer" || e.reach.kind === "folder"
      ? `pointer at R${e.reach.fromRung} ${e.reach.fromPath}:${e.reach.line}`
      : e.reach.kind;
  const header = [
    `<!-- R${RUNG_NO[e.rung]} (${e.rung}) · pointer depth ${e.depth}`,
    `     source: ${e.path}`,
    `     scanned: L${e.scan.from}–${e.scan.to} of ${e.totalLines} · ~${e.tokens} tokens`,
    ...(e.scan.reason
      ? [
          `     partial: ${e.scan.reason}`,
          `     lines outside this range are NOT OBSERVED, not missing`,
        ]
      : []),
    `     reached by: ${reach} -->`,
    "",
  ].join("\n");
  writeFileSync(
    file,
    e.binary ? `${header}[binary or non-text asset]\n` : header + e.text,
  );
});

writeFileSync(
  join(outDir, "trace.json"),
  JSON.stringify(
    {
      skill: name,
      skillPath: rel(join(skillDir, "SKILL.md")),
      generatedAt: now.toISOString(),
      frontmatter: fm,
      score: score(result.findings),
      maxDepth: trace.maxDepth,
      rungs: trace.entries.map(({ text: _t, abs: _a, ...keep }) => keep),
      pointerGraph: trace.pointerGraph,
      brokenPointers: trace.brokenPointers,
      unreachable: trace.unreachable,
      notObserved: trace.depthCut,
      cycles: trace.cycles,
      anchorMisses: trace.anchorMisses,
      generalMissing: trace.generalMissing,
      crossSkillMentions: cross,
      findings: result.findings,
    },
    null,
    2,
  ) + "\n",
);

writeFileSync(
  join(outDir, "report.md"),
  renderReport({
    name,
    skillDir,
    outDir,
    stamp: now.toISOString(),
    trace,
    fm,
    result,
    cross,
  }),
);

const s = score(result.findings);
console.log(
  `✓ traced ${trace.entries.length} file(s) across 4 rungs for "${name}"`,
);
console.log(`  mechanical score ${s.points}/${s.total} (band ${s.band})`);
for (const f of result.findings.filter(
  (x) => x.status === "fail" || x.status === "warn",
)) {
  console.log(checkLine(f));
}
console.log(`  trace:  ${rel(traceDir)}`);
console.log(`  report: ${rel(join(outDir, "report.md"))} — ungraded scaffold`);
console.log(
  "  next:   read every file in trace/, then fill A, B, the validation checks, the moves and the",
);
console.log(
  "          verdict, and replace the banner. The score above is not the result.",
);
