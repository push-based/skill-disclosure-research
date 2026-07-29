// report-values — the data behind every {{MARKER}} in the rating report.
//
// Kept beside the checks rather than in the skill: it is derived from the model, so
// it belongs with the model. The skill's report.mjs is then pure substitution —
// read trace.json, fill the template, write report.md.

import { basename, dirname, join } from "node:path";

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

const RUNG_NO = { general: 0, domain: 1, task: 2, specialised: 3 };
const ICON = { pass: "✅", warn: "⚠️", fail: "❌", info: "ℹ️" };

// The mechanical-checks table: one row per check, status and summary.
const checkTable = (findings) =>
  findings
    .map(
      (f) => `| ${ICON[f.status]} ${f.status} | \`${f.id}\` | ${f.message} |`,
    )
    .join("\n");

// Every {{MARKER}} the report template fills, computed from the model. This is
// derived data, not presentation: the template decides the shape and the wording,
// this decides the values, and the skill's renderer only substitutes.
function reportValues({
  name,
  skillPath,
  outDir,
  stamp,
  trace,
  fm,
  findings,
  score,
  cross,
  short,
}) {
  // The shortener travels with the model, so every path in the report is
  // shortened against this skill's prefix and no other.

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

  return {
    // The script fills the mechanical half only. Say so at the top, so a scaffold is never read as
    // a finding of "nothing wrong" — grading replaces this line with the graded one.
    // Deliberately does NOT quote the graded banner: a scaffold containing the graded wording
    // makes every status grep match, which is the one thing this line exists to prevent.
    STATUS:
      "> ⚠️ **Ungraded scaffold.** The scan scope, path map and mechanical checks below are complete. " +
      "Sections A, B, Validation checks, Ranked moves and Verdict read `TBD` because nobody has judged them yet — " +
      "that is *not looked at*, not *nothing found*. Grading replaces this whole banner; the wording is in step 7 of the skill.",
    NAME: name,
    SKILL_PATH: skillPath,
    INVOCATION: /^true$/i.test(fm?.["disable-model-invocation"] ?? "")
      ? "user-invoked"
      : "model-invoked",
    RUN: stamp,
    TRACE_DIR: join(outDir, "trace"),
    FILE_COUNT: trace.entries.length,
    ALWAYS_TOKENS: always,
    // Tokens behind a pointer: everything on the specialised rung. Derived here
    // rather than carried in the JSON — two numbers that must agree are one too many.
    DEFERRED_TOKENS: Math.round(
      trace.entries
        .filter((e) => e.rung === "specialised")
        .reduce((n, e) => n + e.chars, 0) / 4,
    ),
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
    CHECK_ROWS: checkTable(findings),
    SCORE: `${score.points}/${score.total}`,
    PERCENT: (score.ratio * 100).toFixed(0),
    BAND: score.band,
    CROSS_SKILL: cross.length
      ? `> Cross-skill mentions found — confirm none of these carry information this skill needs but may not have loaded:\n${[
          ...new Set(
            cross.map(
              (c) => `> - \`${c.skill}\` mentioned in \`${short(c.file)}\``,
            ),
          ),
        ].join("\n")}`
      : "> No other skill is named in this skill's text — nothing depends on an unloaded skill by name.",
  };
}

export { reportValues };
