// PB0xx — markdownlint custom rules for skill docs.
//
// Thin adapters, every one of them. Each decision lives in a predicate inside the
// skill-progressive-disclosure skill, which the disclosure registry uses for the
// rating report — so a rule here and a report row cannot disagree. Everything in
// this file is translation: markdownlint's params in, onError out.
//
// What running here buys over the script: a file:line an editor opens, inline
// `<!-- markdownlint-disable-next-line PB00x -->` suppression, and per-directory
// severity through the config layering. Enabled in projects/skills only.
//
// Scope: all of these judge a *task* rung, so they apply to SKILL.md and nothing
// else. A reference file has no triggers to state and no steps to complete.

import { readFileSync } from "node:fs";

import {
  bodyOf,
  parseFrontmatter,
} from "../../../projects/skills/meta/skill-progressive-disclosure/scripts/graph.mjs";
import {
  bodyNames,
  hasTriggerPhrasing,
  isSprawling,
  vagueSteps,
} from "../../../projects/skills/meta/skill-progressive-disclosure/scripts/rules.mjs";

const isSkillFile = (name) => /(^|\/)SKILL\.md$/.test(name);

// A rule that reads the whole file once. `check` returns errors to report.
//
// The text comes from disk, not from params.lines: markdownlint strips front
// matter before handing a rule its lines, and these predicates need the
// frontmatter (for the description) and the true character count. Reading the
// file keeps this rule and the report measuring the same bytes.
const skillRule = (id, alias, description, check) => ({
  names: [id, alias],
  description,
  tags: ["disclosure"],
  parser: "none",
  function(params, onError) {
    if (!isSkillFile(params.name)) return;
    const text = readFileSync(params.name, "utf8");
    for (const err of check(text, params) ?? []) onError(err);
  },
});

// markdownlint numbers a rule's lines from the body, adding the stripped front
// matter back itself, so a frontmatter finding has no line to land on. Report it
// on the body's first line.
const FRONTMATTER_FINDING_LINE = 1;

export default [
  skillRule(
    "PB002",
    "skill-triggers",
    "A model-invoked description must say when to fire",
    (text) => {
      const fm = parseFrontmatter(text);
      // A user-invoked skill is reached only by a human; it needs no trigger.
      if (/^true$/i.test(fm?.["disable-model-invocation"] ?? "")) return [];
      if (hasTriggerPhrasing(fm?.description)) return [];
      return [
        {
          lineNumber: FRONTMATTER_FINDING_LINE,
          detail:
            "states identity but no trigger — the agent cannot tell when to fire it",
        },
      ];
    },
  ),

  skillRule(
    "PB003",
    "skill-inputs",
    "SKILL.md must name what it needs before it can run",
    (text) =>
      bodyNames("inputs", bodyOf(text))
        ? []
        : [{ lineNumber: 1, detail: "never names its inputs" }],
  ),

  skillRule(
    "PB004",
    "skill-output",
    "SKILL.md must name the deliverable it produces",
    (text) =>
      bodyNames("output", bodyOf(text))
        ? []
        : [{ lineNumber: 1, detail: "never names its output" }],
  ),

  skillRule(
    "PB005",
    "skill-routing",
    "SKILL.md must name when to load another skill instead",
    (text) =>
      bodyNames("routing", bodyOf(text))
        ? []
        : [{ lineNumber: 1, detail: "never names a hand-off point" }],
  ),

  skillRule(
    "PB006",
    "skill-completion-criteria",
    "Every ordered step must end on something checkable",
    (text) =>
      vagueSteps(bodyOf(text)).vague.map((v) => ({
        lineNumber: v.line,
        detail: `step ${v.n}${v.section ? ` of "${v.section}"` : ""} does not end on something checkable`,
      })),
  ),

  skillRule(
    "PB007",
    "skill-sprawl",
    "SKILL.md must stay lean enough to load every turn",
    (text) => {
      const lines = text.split(/\r?\n/).length;
      return isSprawling(text.length, lines)
        ? [
            {
              lineNumber: 1,
              detail: `${lines} lines / ${text.length} chars — over the lean bar`,
            },
          ]
        : [];
    },
  ),
];
