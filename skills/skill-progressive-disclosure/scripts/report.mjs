#!/usr/bin/env node
// report — fill assets/report.template.md from a traced run.
//
//   node <this> tmp/.../trace.json
//
// Pure substitution. Every value comes from trace.json, which the engine wrote
// (tooling/lint/disclosure); every {{MARKER}} and all wording comes from the
// template. Editing the template changes the report without touching code, and
// nothing here needs to know what a rung or a check is.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "assets",
  "report.template.md",
);

const jsonPath = process.argv[2];
if (!jsonPath) {
  console.error("usage: report.mjs <run-dir>/trace.json");
  process.exit(1);
}

const run = JSON.parse(readFileSync(jsonPath, "utf8"));
const outDir = dirname(resolve(jsonPath));

// Leading comment blocks — the how-to-use header and any lint directive — are not
// part of the report. Whether the markers and the values agree is the engine's
// `report-template` check, so this only substitutes.
let text = readFileSync(TEMPLATE, "utf8").replace(
  /^(?:<!--[\s\S]*?-->\s*)+/,
  "",
);
for (const [marker, value] of Object.entries(run.report)) {
  text = text.split(`{{${marker}}}`).join(String(value));
}
// An optional section that renders empty leaves a blank line behind; close the gap.
writeFileSync(join(outDir, "report.md"), text.replace(/\n{3,}/g, "\n\n"));

console.log(`✓ report: ${join(outDir, "report.md")}`);
