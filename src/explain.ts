import { ruleLabel } from "./compiler/identity";
import { pickName } from "./pf1/dependencies";
import { damageName } from "./pf1/combat-terms";
import type { Action, Filter, Predicate } from "./adjustment";
import type { CatalogRecord } from "./compiler/records";
import type { Input } from "./herolab";
import { adjustmentEntries } from "./pf1/adjustment-entries";
import { Analysis, describeAccess, describeAmount, describeEffect } from "./pf1/analysis";
import { timing } from "./pf1/timing";

function property({ group, tag }: Filter) {
  if (group === "wType") return damageName(tag);
  if (group === "Helper" && tag === "Keen") return "Keen";
  return group + "." + tag;
}

function condition(p: Predicate): string {
  switch (p.kind) {
    case "compare": return [describeAmount(p.left), p.op, describeAmount(p.right)].join(" ");
    case "matches": return pickName(p.target) + (p.filter.exclude ? " lacks " : " has ") + property(p.filter) +
      (p.filter.group === "wType" ? " damage" : "");
    case "all": case "any": return p.kind + "(" + p.terms.map(condition).join(", ") + ")";
    default: return p.kind + " " + p.id;
  }
}

function context(parent: Action, child: Action) {
  switch (parent.kind) {
    case "ordered": return "sequence step " + (parent.effects.indexOf(child) + 1) + "/" + parent.effects.length;
    case "when": return "when " + condition(parent.test);
    case "each": {
      const filters = parent.item.from.filters?.map(f => (f.exclude ? "!" : "") + property(f));
      return "each " + [parent.item.from.type, ...filters ?? []].join(" ");
    }
    case "eachBootstrap": return "each grant from " + ("id" in parent.target ? parent.target.id : "the chosen definition");
    default: return parent.kind;
  }
}

function explainAnalysis(report: Analysis) {
  const lines = report.details.map(line => "  " + line);
  for (const effect of report.effects.values()) {
    const { action, parents, inputs, scheduled, reason } = effect;
    const path = parents.map((block,i) => context(block,parents[i+1] ?? action));
    lines.push("  " + [...path, describeEffect(effect)].join(" → "));
    if (effect.target) lines.push("    Target " + [effect.target.id, effect.target.group, effect.target.tag].filter(Boolean).join(" "));
    const fields = new Set(inputs.fields.map(describeAccess));
    if (inputs.ready) fields.add(inputs.ready.source + " available at " + timing[inputs.ready.step].join("/"));
    if (fields.size) lines.push("    Reads " + [...fields].join(", "));
    if (action.kind === "bonus") {
      const signed = typeof action.amount !== "number" && (action.bonusType === "morale" || action.bonusType === "luck");
      const fields = signed ? action.field + " / Pen" + action.field.slice(3) : action.field;
      lines.push("    Native " + action.bonusType + (signed ? " modifier" : action.penalty ? " penalty" : " bonus") +
        " stacking (" + fields + ")");
    }
    if (action.kind === "add") lines.push("    Additive contribution");
    if (effect.owner.native) lines.push("    Uses the native equipment macro");
    else if (scheduled) lines.push("    " + (effect.slot ?? timing[scheduled]).join("/") + " — " + reason);
  }
  for (const conflict of report.conflicts) lines.push("  Conflict: " + conflict);
  return lines;
}

function explainRecord(record: CatalogRecord) {
  const { name, id, programs } = record.identity;
  const lines = [ruleLabel(id, name)];
  if (record.analysis instanceof Analysis) lines.push(...explainAnalysis(record.analysis));
  for (const grant of record.grants ?? []) lines.push("  Grants " + grant.id);
  const stages = new Set([...record.programs ?? [], ...programs ?? []].flatMap(p =>
    p.kind === "run" ? [p.stage.phase + "/" + (p.stage.priority ?? "default")] : []));
  if (stages.size) lines.push("  Evaluations: " + [...stages].join(", "));
  if (programs?.length || stages.size && (!(record.analysis instanceof Analysis) ||
      !record.analysis.effects.size && !record.analysis.details.length))
    lines.push("  Specialized or explicit programs (opaque)");
  if (lines.length === 1) lines.push("  Catalog data");
  return lines;
}

// Use the same walk as compilation. No XML parsing or character evaluation.
export function explain(input: Input): string {
  const lines: string[] = [];
  for (const rule of "kind" in input ? [input] : input) {
    if (rule.kind === "data" && "records" in rule && Array.isArray(rule.records)) {
      for (const record of rule.records) lines.push(...explainRecord(record));
      continue;
    }
    lines.push("id" in rule ? ruleLabel(rule.id, rule.source.name) : rule.source.name);
    if (rule.kind === "adjustment") {
      lines.push("  Condition: adjustment enabled");
      adjustmentEntries(rule, new Set(), new Map(), report => lines.push(...explainAnalysis(report)));
      if (rule.programs?.length || rule.setup?.length || rule.polyForm) lines.push("  Explicit or native programs (opaque)");
    } else if (rule.kind === "rows") {
      const { mode, count, replacement } = rule.batch;
      lines.push("  " + (mode === "sample" ? "Draw " + count + (replacement ? " with" : " without") + " replacement" :
        count + " fixed effects"), "  Ends: " + rule.endWhen, "  Tracker lifecycle (specialized)");
    } else lines.push("  " + rule.kind + " (opaque)");
  }
  return lines.join("\n");
}
