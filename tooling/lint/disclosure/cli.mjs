#!/usr/bin/env node
// Tier 2 (structure): every mechanical disclosure check, over every skill.
// Run: pnpm lint:disclosure
//
// Two modes, one engine:
//   (default)        run every check over every skill and exit non-zero on a fail
//   --json           the same run as machine-readable JSON on stdout
//   --trace <skill>  write one run — trace/ plus trace.json — for the rating report
//
// The rating report is rendered from that JSON by the skill's report.mjs, so a
// finding in the gate and a row in a report are the same computation.
//
// A check's status carries its severity. Only the checks listed in
// GATING_CHECKS fail the build — the rest read prose with a keyword regex and
// would fail correct skills, so they are reported and tolerated.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { diagnosticLines } from "./format.mjs";
import { reportValues } from "./report-values.mjs";
import {
  DEFAULT_MAX_DEPTH,
  RUNG_NO,
  findSkillDirs,
  parseFrontmatter,
  rel,
  resolveTarget,
  traceSkill,
} from "./graph.mjs";
import {
  GATING_CHECKS,
  RULE_DESCRIPTIONS,
  checks,
  crossSkillMentions,
  score,
} from "./rules.mjs";

const MAX_DEPTH = DEFAULT_MAX_DEPTH;

// `--trace <skill>` writes one run: the exact text loaded per rung, plus trace.json
// carrying the model, the findings and the score. The skill's report.mjs renders
// that JSON — it is the only handoff between the engine and the rating.
const traceFlag = process.argv.indexOf("--trace");
if (traceFlag !== -1) {
  const target = process.argv[traceFlag + 1];
  const outArg = process.argv.indexOf("--out");
  const all = findSkillDirs();
  const skillDir = resolveTarget(target, all);
  const trace = traceSkill(skillDir, MAX_DEPTH);
  const fm = parseFrontmatter(trace.task.text);
  const findings = checks(trace, fm, skillDir).findings;
  const outDir = resolve(
    outArg !== -1
      ? process.argv[outArg + 1]
      : "tmp/skill-progressive-disclosure/run",
  );
  const traceDir = join(outDir, "trace");
  mkdirSync(traceDir, { recursive: true });

  const p2 = (n) => String(n).padStart(2, "0");
  trace.entries.forEach((e, i) => {
    const flat = e.path.replace(/[/\\]/g, "__");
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
      join(
        traceDir,
        `${RUNG_NO[e.rung]}-${p2(i)}-${flat}${e.binary ? ".txt" : ""}`,
      ),
      e.binary ? `${header}[binary or non-text asset]\n` : header + e.text,
    );
  });

  const { entries, task, shorten: _s, ...rest } = trace;
  const model = {
    ...rest,
    task: { chars: task.chars, lines: task.lines },
    entries: entries.map(({ text: _t, abs: _a, ...keep }) => keep),
  };
  const cross = crossSkillMentions(trace, skillDir, all);
  writeFileSync(
    join(outDir, "trace.json"),
    JSON.stringify(
      {
        skill: skillDir.split("/").pop(),
        skillPath: rel(join(skillDir, "SKILL.md")),
        generatedAt: new Date().toISOString(),
        frontmatter: fm,
        score: score(findings),
        findings,
        crossSkillMentions: cross,
        // The model, minus the loaded text: trace/ already holds that verbatim.
        trace: model,
        // Every {{MARKER}} the report template fills. The renderer substitutes
        // these and does nothing else.
        report: reportValues({
          name: skillDir.split("/").pop(),
          skillPath: rel(join(skillDir, "SKILL.md")),
          outDir,
          stamp: new Date().toISOString(),
          trace: model,
          fm,
          findings,
          score: score(findings),
          cross,
          short: trace.shorten,
        }),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `✓ ${trace.entries.length} file(s) traced for "${skillDir.split("/").pop()}"`,
  );
  console.log(`  ${join(outDir, "trace.json")}`);
  process.exit(0);
}

const skillDirs = findSkillDirs();
if (skillDirs.length === 0) {
  console.error("✗ no skills found — nothing to check");
  process.exit(1);
}

const rows = [];
for (const dir of skillDirs) {
  const skill = rel(dir);
  try {
    const trace = traceSkill(dir, MAX_DEPTH);
    const fm = parseFrontmatter(trace.task.text);
    for (const f of checks(trace, fm, dir).findings) {
      rows.push({ skill, ...f });
    }
  } catch (err) {
    rows.push({
      skill,
      id: "trace-failed",
      status: "fail",
      message: `could not run the checks: ${err.message}`,
    });
  }
}

// Only a gating check's `fail` fails the build; a heuristic check's `fail` is
// still shown, alongside the warnings, for a human to judge.
// `--json` emits every check, not just the ones with output: a consumer deciding
// what to show needs the passes too, and the exit code stays the same either way.
const JSON_MODE = process.argv.includes("--json");
if (JSON_MODE) {
  const gating = (r) => r.status === "fail" && GATING_CHECKS.has(r.id);
  console.log(
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        skills: skillDirs.length,
        checksRun: rows.length,
        gatingChecks: [...GATING_CHECKS],
        summary: {
          fail: rows.filter(gating).length,
          warn: rows.filter(
            (r) => r.status === "warn" || (r.status === "fail" && !gating(r)),
          ).length,
          pass: rows.filter((r) => r.status === "pass").length,
          info: rows.filter((r) => r.status === "info").length,
        },
        findings: rows.map((r) => ({
          skill: r.skill,
          rule: r.id,
          status: r.status,
          gates: gating(r),
          description: RULE_DESCRIPTIONS[r.id] ?? null,
          message: r.message,
          diagnostics: r.diagnostics ?? [],
        })),
      },
      null,
      2,
    ),
  );
  // NOT process.exit(): stdout is async when piped, and exiting truncates it.
  process.exitCode = rows.filter(gating).length > 0 ? 1 : 0;
}

const fails = JSON_MODE
  ? []
  : rows.filter((r) => r.status === "fail" && GATING_CHECKS.has(r.id));
const warns = JSON_MODE
  ? []
  : rows.filter(
      (r) =>
        r.status === "warn" ||
        (r.status === "fail" && !GATING_CHECKS.has(r.id)),
    );

if (!JSON_MODE && fails.length === 0 && warns.length === 0) {
  console.log(
    `✓ all mechanical checks pass in ${skillDirs.length} skills (${rows.length} checks run)`,
  );
}

for (const skill of [
  ...new Set([...fails, ...warns].map((r) => r.skill)),
].sort()) {
  console.error(`\n${skill}`);
  for (const r of [...fails, ...warns]
    .filter((x) => x.skill === skill)
    .sort((a, b) => a.id.localeCompare(b.id))) {
    for (const line of diagnosticLines(r)) console.error(line);
  }
}

const byRule = new Map();
for (const r of [...fails, ...warns])
  byRule.set(r.id, (byRule.get(r.id) ?? 0) + 1);

if (!JSON_MODE)
  console.error(
    `\n${fails.length} fail, ${warns.length} warn across ${skillDirs.length} skills (${rows.length} checks run)` +
      `\nby check: ${[...byRule]
        .sort((a, b) => b[1] - a[1])
        .map(([id, n]) => `${id} ${n}`)
        .join(", ")}`,
  );
if (!JSON_MODE)
  for (const [id] of byRule) {
    if (RULE_DESCRIPTIONS[id])
      console.error(`  ${id}: ${RULE_DESCRIPTIONS[id]}`);
  }

// exitCode, never exit(): a pending async stdout write would be truncated.
if (!JSON_MODE) process.exitCode = fails.length > 0 ? 1 : 0;
