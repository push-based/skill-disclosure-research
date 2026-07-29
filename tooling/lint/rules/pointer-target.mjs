// PB001 — a markdownlint custom rule: every pointer must resolve.
//
// A thin adapter, deliberately. The decision lives in `brokenPointersIn` inside
// the skill-progressive-disclosure skill, which the graph walk uses too — so this
// rule and the disclosure gate cannot disagree about what a broken pointer is.
// Everything here is translation: markdownlint's params in, onError out.
//
// Running as a markdownlint rule is what buys the things a bespoke script cannot:
// a file:line an editor can open, inline `<!-- markdownlint-disable-next-line -->`
// suppression, and per-directory severity through the config layering already in
// place. It is enabled only under projects/skills — see that folder's
// .markdownlint.jsonc.

import {
  brokenPointersIn,
  missingAnchorsIn,
} from "../../../projects/skills/meta/skill-progressive-disclosure/scripts/graph.mjs";

const pointerTarget = {
  names: ["PB001", "pointer-target"],
  description: "Pointer target must exist",
  tags: ["links", "disclosure"],
  // The rule reads raw lines, not the parsed token stream.
  parser: "none",
  function: function PB001(params, onError) {
    for (const { line, target, kind } of brokenPointersIn(
      params.lines.join("\n"),
      params.name,
    )) {
      // The graph records a reference definition's line as 0 — "unknown" — and
      // markdownlint requires a real line. Those are left to the disclosure gate,
      // which reports without a location rather than guessing one.
      if (!line || line < 1) continue;
      onError({
        lineNumber: line,
        detail: `"${target}" does not exist${kind === "mention" ? " (sibling asset named in prose)" : ""}`,
        context: target,
      });
    }
  },
};

// PB008 — a section pointer whose target file has no such heading. Deterministic
// like PB001: the heading either exists or it does not. Same slug rule as the
// graph walk, via `missingAnchorsIn`.
const pointerAnchor = {
  names: ["PB008", "pointer-anchor"],
  description: "Section pointer must resolve to a heading",
  tags: ["links", "disclosure"],
  parser: "none",
  function: function PB008(params, onError) {
    for (const { line, target, anchor } of missingAnchorsIn(
      params.lines.join("\n"),
      params.name,
    )) {
      if (!line || line < 1) continue;
      onError({
        lineNumber: line,
        detail: `"${target}" has no heading matching "#${anchor}", so the pointer scopes nothing`,
        context: `#${anchor}`,
      });
    }
  },
};

export default [pointerTarget, pointerAnchor];
