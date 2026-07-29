#!/usr/bin/env node
// skill-progressive-disclosure — trace what text a skill loads at each rung of the
// disclosure ladder, run the mechanical checks over that trace, and scaffold the rating report.
//
//   node .claude/skills/meta/skill-progressive-disclosure/scripts/skill-progressive-disclosure.mjs <skill-name-or-path> [--out <dir>]
//
// Writes tmp/skill-progressive-disclosure/<name>-<YYYYMMDD-HHMMSS>/ containing:
//   trace/…      the actual text loaded, one file per source, named by rung + load order
//   trace.json   machine-readable trace + findings
//   report.md    the rating: mechanical checks scored, judgement rows left as TBD

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_ROOTS = ["skills", ".claude/skills"];
const TEXT_EXT = new Set([
  ".md",
  ".txt",
  ".html",
  ".yaml",
  ".yml",
  ".json",
  ".mjs",
  ".js",
  ".py",
  ".sh",
]);

// ── repo root ────────────────────────────────────────────────────────────────

function findRepoRoot() {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (dir !== "/") {
    if (existsSync(join(dir, "package.json"))) return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}

const ROOT = findRepoRoot();
// Repo-relative where possible; absolute for a target outside the repo, since a path climbing
// out through `../../..` is harder to read than the absolute one.
const rel = (p) => {
  const r = relative(ROOT, p);
  return !r ? basename(p) : r.startsWith("..") ? p : r;
};

// Every path inside the skill repeats the same long prefix, so the report drops it and starts at
// the skill folder — `persona/SKILL.md:12` instead of `skills/editorial/persona/SKILL.md:12`. The
// full path stays in the report header and in trace.json. Applied to whole strings, so paths
// embedded in a sentence shorten too.
// Only paths inside the skill shorten — a rung-1 `skills/content/README.md` would otherwise
// collapse to a context-free `README.md`.
let SKILL_PREFIX_RE = null;
const short = (s) =>
  SKILL_PREFIX_RE ? String(s).replace(SKILL_PREFIX_RE, "") : String(s);

function setShortPrefix(skillDir) {
  const parent = rel(dirname(skillDir));
  if (!parent || parent.startsWith("/")) return; // skill outside the repo: leave paths as they are
  const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  SKILL_PREFIX_RE = new RegExp(
    `${escape(parent)}/(?=${escape(basename(skillDir))}/)`,
    "g",
  );
}

// ── target resolution ────────────────────────────────────────────────────────

function findSkillDirs() {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && e.name === "SKILL.md")) out.push(dir);
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name === "node_modules" || e.name === "tmp") continue;
      walk(join(dir, e.name));
    }
  };
  for (const r of SKILL_ROOTS) walk(join(ROOT, r));
  return out;
}

function resolveTarget(arg, allSkillDirs) {
  const candidate = isAbsolute(arg) ? arg : resolve(ROOT, arg);
  if (existsSync(candidate)) {
    const dir = statSync(candidate).isDirectory()
      ? candidate
      : dirname(candidate);
    if (existsSync(join(dir, "SKILL.md"))) return dir;
  }
  const byName = allSkillDirs.filter((d) => basename(d) === arg);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    fail(
      `"${arg}" matches several skills:\n${byName.map((d) => `  - ${rel(d)}`).join("\n")}\nPass a path instead.`,
    );
  }
  fail(
    `No skill named or located at "${arg}". Known skills:\n${allSkillDirs
      .map((d) => `  - ${basename(d)} (${rel(d)})`)
      .join("\n")}`,
  );
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

// ── frontmatter (same shape as scripts/validate-frontmatter.mjs) ─────────────

function parseFrontmatter(text) {
  if (!text.startsWith("---")) return null;
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== "---") return null;
  const data = {};
  let i = 1;
  while (i < lines.length) {
    if (lines[i].trim() === "---") return data;
    const m = lines[i].match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) {
      i++;
      continue;
    }
    const [, key, raw] = m;
    if (/^[|>][-+]?$/.test(raw.trim())) {
      const parts = [];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() !== "---" &&
        /^\s+\S/.test(lines[i])
      ) {
        parts.push(lines[i].trim());
        i++;
      }
      data[key] = parts.join(" ").trim();
    } else {
      data[key] = raw.trim();
      i++;
    }
  }
  return null;
}

function bodyOf(text) {
  const m = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return m ? text.slice(m[0].length) : text;
}

// ── pointer extraction ───────────────────────────────────────────────────────

const LINK_RE = /\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const REFDEF_RE = /^\[[^\]]+\]:\s*(\S+)/gm;
// Both path patterns consume a trailing `#anchor`, so a path inside an anchored markdown link is
// recognised as the same pointer the link already recorded — not as a second, whole-file one.
const EXT = "md|txt|html|yaml|yml|json|mjs|js|py|sh|pptx|pdf|png";
const ANCHOR = "(?:#[A-Za-z0-9_-]+)?";
const CODEPATH_RE = new RegExp(
  `\`([A-Za-z0-9_./*-]+\\.(?:${EXT})${ANCHOR})\``,
  "g",
);
// A path-looking token in plain prose or inside a fenced command — needs a slash, so bare
// filenames ("save it as persona.md") stay out.
const PLAINPATH_RE = new RegExp(
  `(?:^|[\\s(<"'])((?:\\.{1,2}/)?[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.*-]+)+\\.(?:${EXT})${ANCHOR})`,
  "g",
);

const ASSET_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".svg",
  ".webp",
  ".pdf",
  ".pptx",
  ".woff2",
]);

// A bare asset filename in a folder that already holds assets of that kind reads as a sibling the
// file expects to find — the `emblem.clean.png` class: named five times as a source of truth,
// present nowhere. Requiring a same-extension sibling keeps output-filename examples out: an
// exporter's `SKILL.md` names `<slide>.png` but ships no PNG of its own.
function isMissingSiblingAsset(raw, fromFile) {
  const ext = extname(raw).toLowerCase();
  if (raw.includes("/") || !ASSET_EXT.has(ext)) return false;
  try {
    return readdirSync(dirname(fromFile)).some(
      (n) => extname(n).toLowerCase() === ext,
    );
  } catch {
    return false;
  }
}

// `kind: "link"` is a claimed pointer — a markdown link the agent is meant to follow, so a
// missing target is a defect. `kind: "mention"` is a backticked filename in prose, traced when it
// happens to resolve; a missing one counts only when it names an asset (see ASSET_EXT).
// Keyed by path *and* anchor: two pointers to the same file naming different sections are two
// different claims about what gets loaded, and collapsing them hides the second one.
function extractPointers(text, fromFile) {
  const found = new Map(); // "abs#anchor" → pointer
  const lines = text.split(/\r?\n/);

  const record = (target, lineNo, kind) => {
    if (!target) return;
    const [rawPath, anchor] = target.split("#");
    const raw = rawPath.trim();
    if (!raw || /^[a-z]+:/i.test(raw) || raw.startsWith("<")) return;
    // Skills name a script the way the command runs it — from the repo root — so a path that
    // resolves against neither the containing file nor the root is what counts as unresolved.
    const sibling = resolve(dirname(fromFile), raw);
    const fromRoot = resolve(ROOT, raw);
    const base =
      !existsSync(sibling) && existsSync(fromRoot) ? fromRoot : sibling;
    for (const abs of expand(base)) {
      const key = `${abs}#${anchor || ""}`;
      const prior = found.get(key);
      // A real link wins over an earlier prose mention of the same file: the link is the
      // pointer the agent follows, so its line is the one to judge the wording at.
      if (!prior || (prior.kind === "mention" && kind === "link")) {
        found.set(key, {
          abs,
          line: lineNo,
          raw,
          kind,
          anchor: anchor || null,
        });
      }
    }
  };

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    LINK_RE.lastIndex = 0;
    let m;
    while ((m = LINK_RE.exec(line))) record(m[2], lineNo, "link");
    for (const re of [CODEPATH_RE, PLAINPATH_RE]) {
      re.lastIndex = 0;
      while ((m = re.exec(line))) record(m[1], lineNo, "mention");
    }
  });
  REFDEF_RE.lastIndex = 0;
  let m;
  while ((m = REFDEF_RE.exec(text))) record(m[1], 0, "link");

  return found;
}

// Expand a single `*` in the basename (skills point at `references/persona-*.md`).
function expand(p) {
  if (!p.includes("*")) return [p];
  const dir = dirname(p);
  const pattern = new RegExp(
    `^${basename(p)
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")}$`,
  );
  try {
    return readdirSync(dir)
      .filter((n) => pattern.test(n))
      .map((n) => join(dir, n))
      .sort();
  } catch {
    return [];
  }
}

// ── trace ────────────────────────────────────────────────────────────────────

const RUNG_NO = { general: 0, domain: 1, task: 2, specialised: 3 };
const DEFAULT_MAX_DEPTH = 5;

const est = (text) => ({
  chars: text.length,
  lines: text.split(/\r?\n/).length,
  tokens: Math.round(text.length / 4),
});

// A file included at a rung is present in whole, unless a pointer names one section — then only
// that section is scanned and the rest is *not observed*, which is a different claim from missing.
// Heading slugs follow GitHub's rule: lowercase, drop punctuation, every space becomes a hyphen.
const slug = (heading) =>
  heading
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s/g, "-");

function sectionRange(text, anchor) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => {
    const m = l.match(/^(#{1,6})\s+(.*)$/);
    return m && slug(m[2].trim()) === anchor.toLowerCase();
  });
  if (start === -1) return null;
  const level = lines[start].match(/^(#+)/)[1].length;
  let end = lines.length - 1;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s/);
    if (m && m[1].length <= level) {
      end = i - 1;
      break;
    }
  }
  return {
    from: start + 1,
    to: end + 1,
    heading: lines[start].replace(/^#+\s*/, "").trim(),
  };
}

function traceSkill(skillDir, maxDepth) {
  const entries = [];
  const seen = new Set();
  const anchorMisses = [];
  const depthCut = [];
  const cycles = [];

  // `reach` records how the file entered the load path, in the report's R-notation.
  const add = (file, rung, depth, reach, anchor) => {
    if (seen.has(file)) return null;
    seen.add(file);
    const full = TEXT_EXT.has(extname(file)) ? readFileSync(file, "utf8") : "";
    const totalLines = full ? full.split(/\r?\n/).length : 0;

    let scan = { from: 1, to: totalLines, reason: null };
    let text = full;
    if (anchor && full) {
      const range = sectionRange(full, anchor);
      if (range) {
        scan = {
          from: range.from,
          to: range.to,
          reason: `pointer names the "${range.heading}" section only`,
        };
        text = full
          .split(/\r?\n/)
          .slice(range.from - 1, range.to)
          .join("\n");
      } else {
        anchorMisses.push({ file: rel(file), anchor });
      }
    }

    const entry = {
      rung,
      depth,
      path: rel(file),
      abs: file,
      reach,
      anchor: anchor ?? null,
      scan,
      totalLines,
      binary: full === "",
      ...est(text),
      text,
    };
    entries.push(entry);
    return entry;
  };

  // rung 0 — general instructions: whatever is always in the window.
  const generalCandidates = [
    join(ROOT, "CLAUDE.md"),
    join(ROOT, "AGENTS.md"),
    join(ROOT, ".claude", "CLAUDE.md"),
    join(homedir(), ".claude", "CLAUDE.md"),
  ];
  const generalMissing = [];
  for (const c of generalCandidates) {
    if (existsSync(c)) add(c, "general", 0, { kind: "always" });
    else generalMissing.push(rel(c));
  }

  // rung 1 — domain: README.md / SKILL.md in the ancestor category directories.
  const domainRoot = SKILL_ROOTS.map((r) => join(ROOT, r)).find((r) =>
    skillDir.startsWith(r + "/"),
  );
  let dir = dirname(skillDir);
  const ancestors = [];
  while (domainRoot && dir.startsWith(domainRoot)) {
    ancestors.unshift(dir);
    dir = dirname(dir);
  }
  for (const a of ancestors) {
    for (const n of ["SKILL.md", "README.md"]) {
      const f = join(a, n);
      if (existsSync(f)) add(f, "domain", 0, { kind: "ancestor" });
    }
  }

  // rung 2 — the task skill itself.
  const skillFile = join(skillDir, "SKILL.md");
  const task = add(skillFile, "task", 0, { kind: "target" });

  // rung 3 — specialised: everything reachable from SKILL.md through pointers.
  const pointerGraph = [];
  const brokenPointers = [];
  const reachedAssets = [];
  const revisits = [];
  let frontier = [{ file: skillFile, depth: 0, ancestors: [skillFile] }];
  while (frontier.length) {
    const next = [];
    for (const { file, depth, ancestors } of frontier) {
      const owner = entries.find((e) => e.abs === file);
      if (!owner || !owner.text) continue;
      const fromRung = RUNG_NO[owner.rung];
      // Pointers are read from the scanned range only — an offset makes the reported line the
      // real one in the file, not the line within the slice.
      const offset = owner.scan.from - 1;
      for (const { abs: target, line, raw, kind, anchor } of extractPointers(
        owner.text,
        file,
      ).values()) {
        const at = line + offset;
        if (!existsSync(target)) {
          if (kind === "link" || isMissingSiblingAsset(raw, file)) {
            brokenPointers.push({
              from: rel(file),
              line: at,
              target: raw,
              kind,
            });
          }
          continue;
        }
        if (!target.startsWith(skillDir + "/")) continue; // outside the skill: not its load

        const edge = {
          from: rel(file),
          fromRung,
          to: rel(target),
          line: at,
          kind,
          anchor: anchor ?? null,
        };

        if (seen.has(target)) {
          // Already in the load path — never scanned twice. A pointer back to a file already on
          // this chain is a cycle; one arriving from elsewhere is just convergence.
          pointerGraph.push({ ...edge, revisit: true });
          if (ancestors.includes(target)) cycles.push({ ...edge });
          else revisits.push({ ...edge });

          // A later pointer can widen a partial scan: one with no anchor, or one naming a second
          // section, means the skill loads more than the first range. Widest wins, and the widened
          // file is re-queued so pointers in the newly visible lines are followed too.
          const prior = entries.find((e) => e.abs === target);
          if (prior?.scan.reason) {
            const second = anchor
              ? sectionRange(readFileSync(target, "utf8"), anchor)
              : null;
            if (anchor && !second)
              anchorMisses.push({ file: rel(target), anchor });
            const widens =
              !anchor || (second && second.from !== prior.scan.from);
            if (widens) {
              const full = readFileSync(target, "utf8");
              prior.scan = {
                from: 1,
                to: prior.totalLines,
                reason: anchor
                  ? "more than one section is pointed at — scanned whole"
                  : null,
              };
              prior.text = full;
              Object.assign(prior, est(full));
              prior.widenedBy = `${rel(file)}:${at}`;
              next.push({
                file: target,
                depth: depth + 1,
                ancestors: [...ancestors, target],
              });
            }
          } else if (
            anchor &&
            !sectionRange(readFileSync(target, "utf8"), anchor)
          ) {
            // Whole file already scanned, but the anchor still claims a heading that is not there.
            anchorMisses.push({ file: rel(target), anchor });
          }
          continue;
        }
        if (depth + 1 > maxDepth) {
          depthCut.push({ ...edge, depth: depth + 1 });
          continue;
        }

        // Skills point at a folder rather than at generated filenames, so a directory pointer
        // reaches everything inside it: the .md files get scanned and followed, the assets count
        // as reached without a trace file of their own.
        if (statSync(target).isDirectory()) {
          pointerGraph.push({ ...edge, to: rel(target) + "/", folder: true });
          for (const name of readdirSync(target).sort()) {
            const child = join(target, name);
            if (statSync(child).isDirectory()) continue;
            if (extname(child) === ".md") {
              const entry = add(child, "specialised", depth + 1, {
                kind: "folder",
                fromRung,
                fromPath: rel(file),
                line: at,
                folder: rel(target) + "/",
              });
              if (entry)
                next.push({
                  file: child,
                  depth: depth + 1,
                  ancestors: [...ancestors, child],
                });
            } else {
              seen.add(child);
              reachedAssets.push({
                path: rel(child),
                dir: rel(target),
                depth: depth + 1,
              });
            }
          }
          continue;
        }

        pointerGraph.push(edge);
        const entry = add(
          target,
          "specialised",
          depth + 1,
          { kind: "pointer", fromRung, fromPath: rel(file), line: at },
          anchor,
        );
        if (entry && extname(target) === ".md")
          next.push({
            file: target,
            depth: depth + 1,
            ancestors: [...ancestors, target],
          });
      }
    }
    frontier = next;
  }

  // Files that ship with the skill but no pointer reaches: outside the loading path, however
  // useful their contents. Repo tooling that is deliberately outside the agent's load (eval
  // harness, human-facing README) does not count.
  const NOT_LOADED_BY_DESIGN = new Set([".DS_Store", "eval.yaml", "README.md"]);
  const unreachable = [];
  const walkSkill = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = join(d, e.name);
      if (e.isDirectory()) {
        walkSkill(f);
      } else if (!seen.has(f) && !NOT_LOADED_BY_DESIGN.has(e.name)) {
        unreachable.push(rel(f));
      }
    }
  };
  walkSkill(skillDir);

  return {
    entries,
    task,
    pointerGraph,
    brokenPointers,
    reachedAssets,
    revisits,
    unreachable,
    anchorMisses,
    depthCut,
    cycles,
    maxDepth,
    generalMissing,
    skillDir,
  };
}

// ── mechanical checks ────────────────────────────────────────────────────────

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

function checks(trace, fm, skillDir) {
  const out = [];
  const push = (id, status, message) =>
    out.push({ id, status, message: short(message) });
  const taskBody = bodyOf(trace.task.text);
  const specialised = trace.entries.filter((e) => e.rung === "specialised");
  const specChars = specialised.reduce((n, e) => n + e.chars, 0);

  // A — can the skill be selected and executed from what it carries?
  const fmProblems = [];
  if (!fm) fmProblems.push("no YAML frontmatter");
  else {
    if (!fm.name) fmProblems.push('missing "name"');
    else if (fm.name !== basename(skillDir))
      fmProblems.push(`name "${fm.name}" ≠ directory "${basename(skillDir)}"`);
    if (!fm.description) fmProblems.push('missing "description"');
  }
  push(
    "frontmatter",
    fmProblems.length ? "fail" : "pass",
    fmProblems.length
      ? fmProblems.join("; ")
      : "name matches the directory and a description is present",
  );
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
      CUES.trigger.test(desc) ? "pass" : "fail",
      CUES.trigger.test(desc)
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
      CUES[id].test(taskBody) ? "pass" : "warn",
      CUES[id].test(taskBody)
        ? `SKILL.md names ${label}`
        : `SKILL.md never names ${label} — check whether the agent could proceed without it`,
    );
  }

  // Completion criteria: every ordered step should end on something checkable.
  const stepBlocks = [];
  {
    const lines = taskBody.split(/\r?\n/);
    let current = null;
    let section = "";
    lines.forEach((line, idx) => {
      const heading = line.match(/^#{1,6}\s+(.*)$/);
      const m = line.match(/^(\d+)\.\s+(.*)$/);
      if (heading) {
        if (current) stepBlocks.push(current);
        current = null;
        section = heading[1].trim();
      } else if (m) {
        if (current) stepBlocks.push(current);
        current = { n: m[1], line: idx + 1, section, text: m[2] };
      } else if (current) {
        current.text += "\n" + line;
      }
    });
    if (current) stepBlocks.push(current);
  }
  const label = (s) =>
    `${s.section ? `${s.section} ` : ""}step ${s.n} (SKILL.md:${s.line})`;
  const vague = stepBlocks.filter((s) => !CUES.completion.test(s.text));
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
  );

  push(
    "unreachable",
    trace.unreachable.length ? "warn" : "pass",
    trace.unreachable.length
      ? `no pointer reaches these, so they are outside the loading path whatever they contain: ${trace.unreachable.join(", ")}`
      : "every shipped file is reachable through a pointer",
  );

  push(
    "anchors-resolve",
    trace.anchorMisses.length ? "warn" : "pass",
    trace.anchorMisses.length
      ? `section pointer names a heading the file does not contain, so it scopes nothing: ${trace.anchorMisses
          .map((a) => `${a.file}#${a.anchor}`)
          .join(", ")}`
      : "every section pointer resolves to a heading",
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
    );
  }

  push(
    "disclosure-ratio",
    trace.task.chars > 12000 && specChars < trace.task.chars ? "warn" : "pass",
    `SKILL.md ${trace.task.chars} chars vs ${specChars} chars behind pointers across ${specialised.length} file(s)`,
  );

  push(
    "sprawl",
    trace.task.chars > 20000 || trace.task.lines > 400 ? "warn" : "pass",
    `SKILL.md is ${trace.task.lines} lines / ~${Math.round(trace.task.chars / 4)} tokens` +
      (trace.task.chars > 20000 || trace.task.lines > 400
        ? " — over the lean bar; look for a branch or reference to disclose"
        : ""),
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

// ── report ───────────────────────────────────────────────────────────────────

const ICON = { pass: "✅", warn: "⚠️", fail: "❌", info: "ℹ️" };

// The report's wording, order, and judged tables live in the template, not here — this only
// fills markers, so editing the template changes the report without touching this script.
const TEMPLATE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "assets",
  "report.template.md",
);

function fillTemplate(values) {
  // Leading comment blocks (the how-to-use header and any lint directive) stay out of the report.
  let text = readFileSync(TEMPLATE, "utf8").replace(
    /^(?:<!--[\s\S]*?-->\s*)+/,
    "",
  );
  for (const [key, value] of Object.entries(values)) {
    const marker = `{{${key}}}`;
    if (!text.includes(marker)) {
      fail(
        `${rel(TEMPLATE)} has no ${marker} to fill — add it or drop the value.`,
      );
    }
    text = text.split(marker).join(String(value));
  }
  const leftover = text.match(/\{\{[A-Z_]+\}\}/g);
  if (leftover) {
    fail(
      `${rel(TEMPLATE)} carries marker(s) the script cannot fill: ${[...new Set(leftover)].join(", ")}`,
    );
  }
  // An optional section that renders empty leaves a blank line behind; collapse the gap.
  return text.replace(/\n{3,}/g, "\n\n");
}

// Assets reached through a folder pointer are reported as the folder — the same convention the
// skills themselves follow, since generated example filenames churn while the folder does not.
// Where the folder carries a README, that index is what a reader should open.
function assetFolders(assets, entries) {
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

  return ["```mermaid", "flowchart TB", ...bands, ...[...edges], "```"].join(
    "\n",
  );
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

  const findingRows = result.findings.map(
    (f) => `| ${ICON[f.status]} ${f.status} | \`${f.id}\` | ${f.message} |`,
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
    REACHED_ASSETS: assetFolders(trace.reachedAssets, trace.entries),
    CHECK_ROWS: findingRows.join("\n"),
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

const argv = process.argv.slice(2);
const target = argv.find((a) => !a.startsWith("--"));
if (!target) {
  fail(
    "usage: node .claude/skills/meta/skill-progressive-disclosure/scripts/skill-progressive-disclosure.mjs <skill-name-or-path> [--out <dir>] [--max-depth=<n>]",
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
setShortPrefix(skillDir); // report paths start at the skill folder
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
      rungs: trace.entries.map(({ text, abs, ...keep }) => keep),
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
  console.log(`  ${ICON[f.status]} ${f.id}: ${f.message}`);
}
console.log(`  trace:  ${rel(traceDir)}`);
console.log(`  report: ${rel(join(outDir, "report.md"))} — ungraded scaffold`);
console.log(
  "  next:   read every file in trace/, then fill A, B, the validation checks, the moves and the",
);
console.log(
  "          verdict, and replace the banner. The score above is not the result.",
);
