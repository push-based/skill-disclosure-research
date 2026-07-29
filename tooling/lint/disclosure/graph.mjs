// graph — the disclosure model: resolve a skill, extract its pointers, walk the
// graph, and report what each rung loads. No judgement, no rendering.
//
// Kept inside the skill so the skill stays self-contained and portable when
// installed on its own. Tier-2 lint rules import this module to get the same
// model the evaluator grades, so a rule and a report can never disagree about
// what the graph is.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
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
// Returns a shortener bound to one skill. Not module state: a caller that walks
// several skills gets one per skill, so a message can never be shortened against
// the wrong prefix — and a caller that forgets to build one gets a type error
// rather than silently long paths.
function makeShortener(skillDir) {
  const parent = rel(dirname(skillDir));
  if (!parent || parent.startsWith("/")) return String; // skill outside the repo
  const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `${escape(parent)}/(?=${escape(basename(skillDir))}/)`,
    "g",
  );
  return (s) => String(s).replace(re, "");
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

// Throws rather than exiting: a module that calls process.exit cannot be used by
// a caller that wants to report the problem its own way — the gate's try/catch
// could never see it. The CLI turns this back into an exit code.
class SkillError extends Error {}

function fail(msg) {
  throw new SkillError(msg);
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

// The one test for a broken pointer, so a lint rule and the graph walk can never
// disagree: the target is absent, and it is either a link the agent is told to
// follow or a named sibling asset the file expects to find.
function isBrokenPointer({ target, kind, raw, file }) {
  if (existsSync(target)) return false;
  return kind === "link" || isMissingSiblingAsset(raw, file);
}

// Section pointers from one file whose target file has no such heading. Uses the
// same slug rule and the same extractor as the walk, so verdicts cannot drift.
function missingAnchorsIn(text, file) {
  const out = [];
  for (const p of extractPointers(text, file).values()) {
    if (!p.anchor || !existsSync(p.abs)) continue;
    if (!TEXT_EXT.has(extname(p.abs).toLowerCase())) continue;
    if (!sectionRange(readFileSync(p.abs, "utf8"), p.anchor)) {
      out.push({ line: p.line, target: p.raw, anchor: p.anchor });
    }
  }
  return out;
}

// Broken pointers in one file, without walking a graph — what a per-file lint
// rule needs. The walker uses the same helpers, so results cannot drift.
function brokenPointersIn(text, file) {
  const out = [];
  for (const { abs, line, raw, kind } of extractPointers(text, file).values()) {
    if (isBrokenPointer({ target: abs, kind, raw, file })) {
      out.push({ line, target: raw, kind });
    }
  }
  return out;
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

  // A link inside a code span is being shown, not followed — a doc teaching
  // `![alt](images/foo.png)` is not pointing at images/foo.png. Blank the span's
  // contents for link matching only; the mention detectors below need the
  // backticks intact, since a backticked filename in prose is what they look for.
  const maskCodeSpans = (line) =>
    line.replace(/`[^`]*`/g, (span) => `\`${" ".repeat(span.length - 2)}\``);

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    LINK_RE.lastIndex = 0;
    let m;
    while ((m = LINK_RE.exec(maskCodeSpans(line))))
      record(m[2], lineNo, "link");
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

  // Resolve a section pointer, recording a miss. Returns the range so a caller that
  // needs it — a revisit deciding whether a second anchor widens a partial scan —
  // does not resolve twice. The one place an anchor miss is recorded.
  const resolveAnchor = (file, anchor, text) => {
    const range = sectionRange(text, anchor);
    if (!range) anchorMisses.push({ file: rel(file), anchor });
    return range;
  };

  // `reach` records how the file entered the load path, in the report's R-notation.
  const add = (file, rung, depth, reach, anchor) => {
    if (seen.has(file)) return null;
    seen.add(file);
    const full = TEXT_EXT.has(extname(file)) ? readFileSync(file, "utf8") : "";
    const totalLines = full ? full.split(/\r?\n/).length : 0;

    let scan = { from: 1, to: totalLines, reason: null };
    let text = full;
    if (anchor && full) {
      const range = resolveAnchor(file, anchor, full);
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
          if (isBrokenPointer({ target, kind, raw, file })) {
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
              ? resolveAnchor(target, anchor, readFileSync(target, "utf8"))
              : null;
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
          } else if (anchor) {
            // Whole file already scanned, but the anchor may still claim a heading
            // that is not there.
            resolveAnchor(target, anchor, readFileSync(target, "utf8"));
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
    shorten: makeShortener(skillDir),
  };
}

export {
  DEFAULT_MAX_DEPTH,
  SkillError,
  ROOT,
  RUNG_NO,
  bodyOf,
  brokenPointersIn,
  missingAnchorsIn,
  fail,
  findSkillDirs,
  parseFrontmatter,
  rel,
  resolveTarget,
  traceSkill,
};
