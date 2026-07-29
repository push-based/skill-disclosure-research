#!/usr/bin/env node
// Tier 2 (structure): every mechanical disclosure check, over every skill.
// Run: pnpm lint:disclosure
//
// This file owns no rules. Both the model and the checks come from the
// skill-progressive-disclosure skill, so a finding here and a row in a rating
// report are the same computation — the gate just runs it across all 13 skills
// on every commit instead of one skill when a human asks.
//
// A check's status carries its severity. Only the checks listed in
// GATING_CHECKS fail the build — the rest read prose with a keyword regex and
// would fail correct skills, so they are reported and tolerated.

import {
  findSkillDirs,
  parseFrontmatter,
  rel,
  traceSkill,
} from "../../../projects/skills/meta/skill-progressive-disclosure/scripts/graph.mjs";
import { diagnosticLines } from "../../../projects/skills/meta/skill-progressive-disclosure/scripts/format.mjs";
import {
  GATING_CHECKS,
  RULE_DESCRIPTIONS,
  checks,
} from "../../../projects/skills/meta/skill-progressive-disclosure/scripts/rules.mjs";

const MAX_DEPTH = 5;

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
const fails = rows.filter(
  (r) => r.status === "fail" && GATING_CHECKS.has(r.id),
);
const warns = rows.filter(
  (r) =>
    r.status === "warn" || (r.status === "fail" && !GATING_CHECKS.has(r.id)),
);

if (fails.length === 0 && warns.length === 0) {
  console.log(
    `✓ all mechanical checks pass in ${skillDirs.length} skills (${rows.length} checks run)`,
  );
  process.exit(0);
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

console.error(
  `\n${fails.length} fail, ${warns.length} warn across ${skillDirs.length} skills (${rows.length} checks run)` +
    `\nby check: ${[...byRule]
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => `${id} ${n}`)
      .join(", ")}`,
);
for (const [id] of byRule) {
  if (RULE_DESCRIPTIONS[id]) console.error(`  ${id}: ${RULE_DESCRIPTIONS[id]}`);
}

process.exit(fails.length > 0 ? 1 : 0);
