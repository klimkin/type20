import { ruleLabel, withRuleContext } from "./compiler/identity";
import type { Definition } from "./dsl";
import { lower } from "./patterns/plan";
import { adjustmentEntries } from "./pf1/adjustment-entries";
import { counterEditor,ownerEntity } from "./pf1/owner-form";
import { poolEntries } from "./pf1/tracker";
import { poolSettings } from "./pf1/pool-plan";
import { rowEntries } from "./pf1/rows";
import { compileData,compileStructure } from "./compiler";
import { type DataEntry,type Thing,dataFile,structureFile,reserve } from "./compiler/document";
export { dataFile,structureFile,type DataEntry,type Entity,type Portal,type Thing,type ThingPart } from "./compiler/document";

type Data = Definition | ReturnType<typeof dataFile>;
export type Input = Data | readonly Data[] | ReturnType<typeof structureFile>;

function definitionLabel(definition: Data | ReturnType<typeof structureFile>) {
  return ruleLabel("id" in definition ? definition.id : definition.source.name,
    typeof definition.source?.name === "string" ? definition.source.name : undefined);
}

export function companion(input: Input) {
  const definitions = "kind" in input ? [input] : input;
  const entities = definitions.flatMap(d => withRuleContext(definitionLabel(d), () => {
    if (d.kind === "data") return d.entities;
    if (d.kind === "rows" && d.layout?.kind === "pools") return [ownerEntity(poolSettings(lower(d)).prefix)];
    if (d.kind === "adjustment" && d.editor) {
      counterEditor(d);
      return [ownerEntity(d.editor.prefix)];
    }
    return [];
  }));
  if (entities.length) return structureFile(definitions[0]!.source.name, entities);
}

export function compile(input: Input): string {
  if ("kind" in input && input.kind === "structure") {
    return compileStructure(input.entries);
  }
  const definitions = "kind" in input ? [input] : input;
  if (!definitions.length) throw new Error("Empty Hero Lab bundle");
  const reserved = new Set<string>();
  const shared = new Map<string, Thing>();
  const multiline = new Set<DataEntry>();
  const parts = definitions.map(definition => withRuleContext(definitionLabel(definition), () => {
    if (definition.kind === "data") return definition.entries;
    if (definition.kind === "adjustment") {
      const editor = counterEditor(definition);
      return [...adjustmentEntries(definition, reserved, shared), ...editor];
    }
    const plan = lower(definition);
    if (plan.prefix !== undefined) return poolEntries(plan);
    for (const i of plan.slots) {
      reserve(reserved, "Custom tag", plan.layout.tagPrefix + i);
    }
    const rows = rowEntries(plan);
    rows.forEach(row => multiline.add(row));
    return rows;
  }));
  const encoding = definitions.some(d => d.kind === "data" || d.kind === "adjustment" || d.kind === "rows" && d.layout?.kind === "pools")
    ? "UTF-8" : "ISO-8859-1";
  return compileData(parts,{ reserved,multiline,encoding });
}
