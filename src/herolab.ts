import { describeInput, ruleLabel, withRuleContext } from "./compiler/identity";
import type { RowDefinition } from "./dsl";
import type { Adjustment } from "./adjustment";
import { spellPlan } from "./pf1/spells";
import { adjustmentEntries } from "./pf1/adjustment-entries";
import { sharedTagTransfer } from "./pf1/native-setup";
import { compileProcedure } from "./compiler/program";
import { counterEditor,ownerEntity } from "./pf1/owner-form";
import { poolEntries } from "./pf1/tracker";
import { poolSettings } from "./pf1/pool-plan";
import { rowEntries } from "./pf1/rows";
import { compileData,compileStructure } from "./compiler";
import { type DataEntry,type Thing,dataFile,structureFile,reserve } from "./compiler/document";
export { dataFile,structureFile,type DataEntry,type Entity,type Portal,type Thing,type ThingPart } from "./compiler/document";

type Data = RowDefinition | Adjustment | ReturnType<typeof dataFile>;
export type Input = Data | readonly Data[] | ReturnType<typeof structureFile>;

function definitionLabel(definition: Data | ReturnType<typeof structureFile>) {
  return ruleLabel("id" in definition ? definition.id : definition.source.name,
    typeof definition.source?.name === "string" ? definition.source.name : undefined);
}

function checkInput(input: Input) {
  for (const entry of Array.isArray(input) ? input : [input]) {
    if (!entry || typeof entry !== "object" ||
        !["data", "structure", "adjustment", "rows"].includes(entry.kind) ||
        (entry.kind === "structure" && Array.isArray(input)))
      throw Error("Expected a Hero Lab definition, received " + describeInput(entry));
    if (typeof entry.source?.name !== "string") {
      const label = "id" in entry ? entry.id : "Hero Lab definition";
      throw Error(label + " — Expected a source name, received " + describeInput(entry.source?.name));
    }
  }
}

export function companion(input: Input) {
  checkInput(input);
  const definitions = "kind" in input ? [input] : input;
  const entities = definitions.flatMap(d => withRuleContext(definitionLabel(d), () => {
    if (d.kind === "data") return d.entities;
    if (d.kind === "rows" && d.layout?.kind === "pools") return [ownerEntity(poolSettings(spellPlan(d)).prefix)];
    if (d.kind === "adjustment" && d.editor) {
      counterEditor(d);
      return [ownerEntity(d.editor.prefix)];
    }
    return [];
  }));
  if (entities.length) return structureFile(definitions[0]!.source.name, entities);
}

export function compile(input: Input): string {
  checkInput(input);
  if ("kind" in input && input.kind === "structure") {
    return compileStructure(input.entries);
  }
  const definitions = "kind" in input ? [input] : input;
  if (!definitions.length) throw new Error("Empty Hero Lab bundle");
  const reserved = new Set<string>();
  const forms = definitions.flatMap(d => d.kind === "adjustment" && d.polyForm ? [d.id] : []).sort();
  const transfer = forms.length > 1 ? sharedTagTransfer(forms[0]+"Tag") : undefined;
  const shared = {things:new Map<string,Thing>(),...(transfer && {transfer})};
  const records = new Set<Thing>();
  const multiline = new Set<DataEntry>();
  const parts = definitions.map(definition => withRuleContext(definitionLabel(definition), () => {
    if (definition.kind === "data") {
      // Raw data files own their scripts. Only lift compiler-built records.
      if ("records" in definition && typeof definition.entries !== "function")
        for (const entry of definition.entries) if (entry[0] === "thing") records.add(entry);
      return definition.entries;
    }
    if (definition.kind === "adjustment") {
      const editor = counterEditor(definition);
      const things = adjustmentEntries(definition,reserved,shared);
      for (const thing of things) records.add(thing);
      return [...editor.filter(e => e[0] === "procedure"),...things,
        ...editor.filter(e => e[0] !== "procedure")];
    }
    const plan = spellPlan(definition);
    if (plan.prefix !== undefined) return poolEntries(plan);
    for (const i of plan.slots) {
      reserve(reserved, "Custom tag", plan.layout.tagPrefix + i);
    }
    const rows = rowEntries(plan);
    for (const row of rows) if (row[0] === "thing") multiline.add(row);
    return rows;
  }));
  const encoding = definitions.some(d => d.kind === "data" || d.kind === "adjustment" || d.kind === "rows" && d.layout?.kind === "pools")
    ? "UTF-8" : "ISO-8859-1";
  if (transfer) parts.push([compileProcedure(transfer.definition)]);
  return compileData(parts,{ reserved,multiline,encoding,records });
}
