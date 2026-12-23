import type { Definition, ToggleDefinition } from "../dsl";
import { lower, validateIdentity, type Plan } from "./plan";
import { scripts } from "../patterns/scripts";
import { adjustmentEntries } from "./adjustment";
import { counterEditor, ownerEntity } from "./owner-form";

import { poolEntries, poolStructure } from "../patterns/pools";

import { type DataEntry, type Thing, type ThingPart, dataFile, structureFile, renderEntries, reserve } from "./document";
export { dataFile, structureFile, type DataEntry, type Entity, type Portal, type Thing, type ThingPart } from "./document";

import { compilePrograms,scheduled } from "./program";
import { numberField,textField,timing,loading,format,compareText,present,trimStart } from "./expressions";
import { debug,choose,set,allowEdits,stopIf,when } from "./effects";
import { same,left } from "./collections";

type Data = Definition | ReturnType<typeof dataFile>;
export type Input = Data | readonly Data[] | ReturnType<typeof structureFile>;

function documentXml(body: string, signature = "Data", encoding = "UTF-8") {
  return `<?xml version="1.0" encoding="${encoding}"?>
<document signature="Hero Lab ${signature}">
${body}
</document>
`;
}

export function toggleScripts(definition: ToggleDefinition, revision?: string): ThingPart[] {
  validateIdentity(definition);
  const { id, source } = definition;
  const active = numberField("pIsOn"),name = textField("livename"),scratch = textField("abText"),output = textField("pSource");
  const label = choose(name,present(active),source.name+" - ON",source.name+" - OFF");
  if (revision === undefined) return compilePrograms([scheduled("Render",150000,[label],1)]);
  const trace = ["T20 "+revision+" "+id+" ",timing," load=",loading," on=",active];
  const sample = (start: typeof scratch | string) => set(scratch,format(start,":",loading,active));
  return compilePrograms([
    scheduled("First",50,[debug(format(...trace)),sample("T20:"+revision)],1),
    scheduled("PreLevel",9900,[debug(format(...trace)),sample(scratch)],2),
    scheduled("Render",150000,[
      label,debug(format(...trace," label=",name)),sample(scratch),
      set(scratch,format(scratch,":",trimStart(name,source.name.length+3))),
      when(present(compareText(output,source.name)),[stopIf(present(compareText(left(output,4),"T20:")))]),
      stopIf(same(output,scratch)),allowEdits,set(output,scratch),
    ],3),
  ]);
}

function toggleThing(definition: ToggleDefinition, revision: string): Thing {
  const { id, source: { name } } = definition;
  return ["thing", { id, name, compset: "InPlay", uniqueness: "useronce",
    description: "Toggle the checkbox to change only this label. No character stats change." },
    ["fieldval", { field: "pSource", value: name }],
    ["fieldval", { field: "pIsOn", value: 0 }],
    ["tag", { group: "Helper", tag: "NoIncr" }],
    ["tag", { group: "Helper", tag: "AdjSpell" }],
    ["tag", { group: "OthAdjCat", tag: "Spell" }],
    ...toggleScripts(definition, definition.trace ? revision : undefined),
  ];
}

export function companion(input: Input) {
  const definitions = "kind" in input ? [input] : input;
  const entities = definitions.flatMap(d => {
    if (d.kind === "data") return d.entities;
    if (d.kind === "rows" && d.layout?.kind === "pools") return poolStructure(lower(d)).entries;
    return d.kind === "adjustment" && d.editor ? [ownerEntity(d.editor.prefix)] : [];
  });
  if (entities.length) return structureFile(definitions[0]!.source.name, entities);
}

export function compile(input: Input): string {
  if ("kind" in input && input.kind === "structure") {
    return documentXml(renderEntries(input.entries, new Set()), "Structure");
  }
  const definitions = "kind" in input ? [input] : input;
  if (!definitions.length) throw new Error("Empty Hero Lab bundle");
  const reserved = new Set<string>();
  const shared = new Map<string, Thing>();
  const multiline = new Set<DataEntry>();
  const parts = definitions.map(definition => {
    if (definition.kind === "data") return definition.entries;
    if (definition.kind === "adjustment") {
      if (definition.profiles) {
        reserve(reserved, "Custom tag", definition.id);
        for (const profile of definition.profiles) reserve(reserved, "Custom tag", profile.id);
      }
      return [...adjustmentEntries(definition, reserved, shared), ...counterEditor(definition)];
    }
    if (definition.kind === "toggle") {
      return (revision: string) => [toggleThing(definition, revision)];
    }
    const plan = lower(definition);
    if (plan.prefix !== undefined) return poolEntries(plan);
    for (const i of plan.slots) {
      reserve(reserved, "Custom tag", plan.layout.tagPrefix + i);
    }
    const rows = rowEntries(plan);
    rows.forEach(row => multiline.add(row));
    return rows;
  });
  const encoding = definitions.some(d => d.kind === "data" || d.kind === "adjustment" || d.kind === "rows" && d.layout?.kind === "pools")
    ? "UTF-8" : "ISO-8859-1";
  const render = (revision: string) => {
    const ids = new Set(reserved);
    // Hero Lab requires one ordered set of sections even across multiple modules.
    const sections = ["fileinfo", "procedure", "thing", "portal", "template", "layout", "panel"];
    const entries: DataEntry[] = [];
    for (const part of parts) {
      const result = typeof part === "function" ? part(revision) : part;
      if (!result.length) throw new Error("Empty Hero Lab document");
      entries.push(...result);
    }
    if (parts.length > 1) entries.sort((a,b) => sections.indexOf(a[0])-sections.indexOf(b[0]));
    return documentXml(renderEntries(entries,ids,multiline), "Data", encoding);
  };
  const first = render("");
  const stamped = definitions.some(d => d.kind === "toggle" && d.trace ||
    d.kind === "data" && typeof d.entries === "function");
  return stamped ? render(Bun.SHA256.hash(first, "hex").slice(0, 8)) : first;
}

function rowEntries(d: Plan): Thing[] {
  const { n, layout, slots: rows } = d;
  const { init, reference, show, overview, transition, apply, label } = scripts(d);
  const name = d.source.name;
  const usage =
    "Check a READY row to apply it. Uncheck to spend it. ONGOING rows stay on while enabled.";
  const help = [
      `${n} rows. Counter 0 shows live rows, 1 includes history.`,
      usage,
      d.endWhen === "manual" ? "Remove manually." : "Ends when all one-use rows are spent.",
      d.source.help,
    ]
      .filter(Boolean)
      .join(" ");
  const child = (i: number): Thing => [
    "thing",{ id: layout.childPrefix+i,name: name+" slot "+i,compset: "InPlay",description: usage },
    ["fieldval",{ field: "pSource",value: name }],["fieldval",{ field: "pIsOn",value: 0 }],
    ["tag",{ group: "Helper",tag: "NoIncr" }],["tag",{ group: "Helper",tag: "AdjInfo" }],
    ...compilePrograms([scheduled("PreLevel",9900+i,transition(i),1),scheduled("PreLevel",10000+i,apply(i),2),
      scheduled("Render",99999989+i,label(i),3)]),
  ];
  return [[
    "thing",{ id: d.id,name,compset: "InPlay",uniqueness: "useronce",description: help },
    ["fieldval",{ field: "pSource",value: name }],["fieldval",{ field: "pDuration",value: "DRAW" }],
    ["fieldval",{ field: "pMinimum",value: 0 }],["fieldval",{ field: "pMaximum",value: 1 }],
    ["fieldval",{ field: "pIsOn",value: 1 }],["tag",{ group: "Helper",tag: d.helper }],
    ["tag",{ group: "Helper",tag: "AdjNoPlus" }],["tag",{ group: "Helper",tag: "AdjInfo" }],
    ...rows.map(i => ["tag",{ group: "Custom",tag: layout.tagPrefix+i,name: name+" row "+i }] as const),
    ...rows.map(i => ["bootstrap",{ thing: layout.childPrefix+i },
      ["containerreq",{ phase: "First",priority: 99 },"hero#Custom."+layout.tagPrefix+i],
      ["autotag",{ group: "Helper",tag: d.helper }]] as const),
    ...compilePrograms([scheduled("First",50,show,1),scheduled("PreLevel",9900,init,2),
      ...(reference.length ? [scheduled("PreLevel",11000,reference,3)] : []),
      scheduled("Render",99999989,overview,reference.length ? 4 : 3)]),
  ],...rows.map(child)];
}
