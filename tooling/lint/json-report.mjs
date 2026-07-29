#!/usr/bin/env node
// Every gate, as JSON. Run: pnpm lint:json
//
// Writes one file per gate into tmp/lint/, plus summary.json across all of them.
// Native JSON is used wherever a tool has it and derived only where it does not:
//
//   lint:md          markdownlint-cli2 + markdownlint-cli2-formatter-json   native
//   lint:syntax      markdownlint-cli --json                                native
//   lint:disclosure  our own --json                                         native
//   format:check     prettier --list-different                              derived: paths only
//   format:py:check  ruff format --check                                    derived: paths only
//
// The two derived gates are honest about being lossy — prettier and ruff report
// *which files* differ, never why, because `--output-format` on ruff's formatter is
// preview-only and prettier has no JSON at all. A consumer gets a file list and an
// exit status, which is everything those tools know.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const OUT = "tmp/lint";
mkdirSync(OUT, { recursive: true });

// Run a command, capturing output whether it exits 0 or not — a failing gate is
// the case we most need the output from.
function run(cmd, args) {
  try {
    return {
      code: 0,
      out: execFileSync(cmd, args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    };
  } catch (err) {
    return {
      code: err.status ?? 1,
      out: `${err.stdout ?? ""}${err.stderr ?? ""}`,
    };
  }
}

const bin = (n) => join("node_modules/.bin", n);
const write = (name, data) => {
  writeFileSync(
    join(OUT, `${name}.json`),
    JSON.stringify(data, null, 2) + "\n",
  );
  return data;
};

const gates = {};

// --- native JSON ------------------------------------------------------------

// markdownlint-cli2's formatter writes its own file; we read and keep it.
{
  // Path is set by "outputFormatters" in .markdownlint-cli2.jsonc.
  const results = join(OUT, "lint-md-raw.json");
  if (existsSync(results)) rmSync(results);
  const r = run(bin("markdownlint-cli2"), []);
  const findings = existsSync(results)
    ? JSON.parse(readFileSync(results, "utf8"))
    : [];
  gates["lint:md"] = write("lint-md", {
    gate: "lint:md",
    tool: "markdownlint-cli2",
    native: true,
    exit: r.code,
    findings,
  });
}

{
  const r = run(bin("markdownlint"), [
    "--json",
    "--config",
    "tooling/lint/syntax/markdownlint.skill-docs.jsonc",
    "--ignore",
    "**/tmp/**",
    "--ignore",
    "**/assets/**",
    "--ignore",
    "node_modules",
    "skills/**/SKILL.md",
    "skills/**/README.md",
    "skills/**/references/**/*.md",
  ]);
  // `--json` prints nothing at all when there is nothing to report.
  const findings = r.out.trim() ? JSON.parse(r.out) : [];
  gates["lint:syntax"] = write("lint-syntax", {
    gate: "lint:syntax",
    tool: "markdownlint-cli",
    native: true,
    exit: r.code,
    findings,
  });
}

{
  const r = run("node", ["tooling/lint/disclosure/cli.mjs", "--json"]);
  gates["lint:disclosure"] = write("lint-disclosure", {
    gate: "lint:disclosure",
    tool: "disclosure/cli.mjs",
    native: true,
    exit: r.code,
    ...JSON.parse(r.out),
  });
}

// --- derived, and lossy by necessity ----------------------------------------

{
  const r = run(bin("prettier"), ["--list-different", "."]);
  const files = r.out
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  gates["format:check"] = write("format-check", {
    gate: "format:check",
    tool: "prettier",
    native: false,
    note: "prettier has no JSON output; --list-different gives paths only",
    exit: files.length ? 1 : 0,
    files,
  });
}

{
  const r = run("ruff", ["format", "--check", "."]);
  // "Would reformat: <path>" per file, then a count line.
  const files = [...r.out.matchAll(/^Would reformat:\s*(.+)$/gm)].map(
    (m) => m[1],
  );
  gates["format:py:check"] = write("format-py-check", {
    gate: "format:py:check",
    tool: "ruff",
    native: false,
    note: "ruff's --output-format is preview-only for the formatter; paths parsed from stdout",
    exit: r.code,
    files,
  });
}

// --- cross-check: do the two hosts agree? -----------------------------------
//
// PB001/PB008 are adapters over the same predicates the registry uses, so a defect
// they see should be one `pointers-resolve`/`anchors-resolve` sees too. Nothing
// else verifies that, and an edit to either side could drift silently.
//
// Reported, not gated, because the two do not have identical coverage by design:
// markdownlint runs over globs and so reaches files no pointer touches, while the
// registry follows the load path. It also skips reference-definition pointers,
// whose line the model records as 0. So "only in markdownlint" is expected; the
// interesting signal is a registry finding markdownlint missed on a file it lints.
function crossCheck(mdFindings, disclosure) {
  const key = (f, l) => `${f}:${l}`;
  const fromMd = new Set(
    mdFindings
      .filter((f) => f.ruleNames.some((n) => n === "PB001" || n === "PB008"))
      .map((f) => key(f.fileName, f.lineNumber)),
  );
  const fromRegistry = new Set(
    disclosure.findings
      .filter(
        (f) => f.rule === "pointers-resolve" || f.rule === "anchors-resolve",
      )
      .flatMap((f) => f.diagnostics)
      .filter((d) => d.line)
      .map((d) => key(d.file, d.line)),
  );
  return {
    agree: [...fromRegistry].every((k) => fromMd.has(k)),
    inBoth: [...fromRegistry].filter((k) => fromMd.has(k)).length,
    onlyInMarkdownlint: [...fromMd].filter((k) => !fromRegistry.has(k)),
    onlyInRegistry: [...fromRegistry].filter((k) => !fromMd.has(k)),
  };
}

const consistency = crossCheck(
  gates["lint:md"].findings,
  gates["lint:disclosure"],
);
write("consistency", consistency);

// --- summary ----------------------------------------------------------------

const summary = write("summary", {
  generatedAt: new Date().toISOString(),
  consistency,
  gates: Object.entries(gates).map(([gate, g]) => ({
    gate,
    tool: g.tool,
    nativeJson: g.native,
    exit: g.exit,
    findings: g.findings?.length ?? g.files?.length ?? g.checksRun ?? 0,
  })),
});

for (const g of summary.gates) {
  console.log(
    `  ${g.exit === 0 ? "✓" : "✗"} ${g.gate.padEnd(16)} ${String(g.findings).padStart(4)} ${g.nativeJson ? "" : "(derived)"}`,
  );
}
console.log(
  `\n  hosts ${consistency.agree ? "agree" : "DISAGREE"} on pointer defects` +
    ` (${consistency.inBoth} in both, ${consistency.onlyInMarkdownlint.length} only in markdownlint,` +
    ` ${consistency.onlyInRegistry.length} only in the registry)`,
);
console.log(`\n${OUT}/ — one file per gate, plus summary.json`);
process.exit(summary.gates.some((g) => g.exit !== 0) ? 1 : 0);
