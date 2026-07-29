// format — how findings are rendered, in one place.
//
// The checks produce data; nothing about presentation lives in them. Both
// consumers render from here: the evaluator for the report's mechanical-checks
// table and its console summary, tooling/lint for the gate's output. Adding a
// third rendering (SARIF, JSON, a CI annotation) means adding a function here,
// not touching a check.

const ICON = { pass: "✅", warn: "⚠️", fail: "❌", info: "ℹ️" };
const MARK = { pass: "✓", warn: "⚠", fail: "✗", info: "·" };

// A diagnostic's location, as an editor can open it.
const at = (d) => (d.line ? `${d.file}:${d.line}` : d.file);

// The report's mechanical-checks table: one row per check, status and summary.
const checkTable = (findings) =>
  findings
    .map(
      (f) => `| ${ICON[f.status]} ${f.status} | \`${f.id}\` | ${f.message} |`,
    )
    .join("\n");

// The evaluator's console line for one check.
const checkLine = (f) => `  ${ICON[f.status]} ${f.id}: ${f.message}`;

// The gate's output: prefer located diagnostics, one per occurrence; fall back
// to the summary for checks whose findings the model cannot place in a file.
function diagnosticLines(finding) {
  if (!finding.diagnostics?.length) {
    return [
      `  ${MARK[finding.status]} ${finding.id.padEnd(24)} ${finding.message}`,
    ];
  }
  return [
    `  ${MARK[finding.status]} ${finding.id}`,
    ...finding.diagnostics.map((d) => `      ${at(d)} — ${d.message}`),
  ];
}

export { ICON, MARK, at, checkLine, checkTable, diagnosticLines };
