import { type DataEntry,type Entity,type Thing,type ThingPart,renderEntries,dataFile } from "./document";
import { type Evaluation, callsProcedure, checkProcedureCalls, compileSharedEvaluation, procedureCalls } from "./program";

function documentXml(body: string, signature: "Data" | "Structure", encoding = "UTF-8") {
  return `<?xml version="1.0" encoding="${encoding}"?>
<document signature="Hero Lab ${signature}">
${body}
</document>
`;
}

export const compileStructure = (entries: readonly Entity[]) => documentXml(renderEntries(entries,new Set()),"Structure");

// Move only complete evaluations. A return still ends the whole operation,
// scratch locals stay private and each caller retains its timing directives.
// Never extract a fragment or turn an existing call into a nested call.
function shareEvaluations(records: ReadonlySet<Thing>,entries: readonly DataEntry[]) {
  // An authored call can target a procedure in another file. Never
  // shadow it by introducing a local definition of the same name.
  const taken = new Set<string>();
  for (const entry of entries) {
    if (entry[0] === "procedure") {
      taken.add(entry[1].id.toLowerCase());
      for (const id of procedureCalls(entry[2])) taken.add(id.toLowerCase());
    }
    if (entry[0] !== "thing") continue;
    const [,,...parts] = entry;
    for (const part of parts) if (part[0] === "eval")
      for (const id of procedureCalls(part[2])) taken.add(id.toLowerCase());
  }
  const groups = new Map<string,{owner:string; script:Evaluation}[]>();
  for (const [,record,...parts] of records) for (const script of parts) {
    if (script[0] !== "eval" || callsProcedure(script[2])) continue;
    const [,stage,body] = script;
    const signature = JSON.stringify([record.compset,stage.phase,stage.priority ?? 0,body]);
    const group = groups.get(signature) ?? [];
    group.push({owner:record.id,script});
    groups.set(signature,group);
  }
  const procedures: DataEntry[] = [];
  const calls = new Map<ThingPart,ThingPart>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    if (group.every(row => row.owner === group[0]!.owner)) continue;
    const id = group.map(({owner,script}) => owner+"E"+(script[1].index ?? 1)).sort()
      .find(name => name.length <= 20 && !taken.has(name.toLowerCase()));
    if (!id) continue;
    const procedure = compileSharedEvaluation(id,group[0]!.script);
    if (!procedure) continue;
    taken.add(id.toLowerCase());
    procedures.push(procedure);
    for (const {script} of group) {
      const [,timing,,...dependencies] = script;
      calls.set(script,["eval",timing,"call "+id,...dependencies]);
    }
  }
  function replace(entry: DataEntry): DataEntry {
    if (entry[0] !== "thing" || !records.has(entry)) return entry;
    const [,attributes,...parts] = entry;
    return ["thing",attributes,...parts.map(p => calls.get(p) ?? p)];
  }
  return { procedures,replace };
}

export function compileData(parts: readonly ReturnType<typeof dataFile>["entries"][],options: {
  reserved: Set<string>; multiline: Set<DataEntry>; encoding: string; records: ReadonlySet<Thing>;
}) {
  const { reserved,multiline,encoding } = options;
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
    checkProcedureCalls(entries);
    const { procedures,replace } = shareEvaluations(options.records,entries);
    entries.unshift(...procedures);
    entries.sort((a,b) => sections.indexOf(a[0])-sections.indexOf(b[0]));
    return documentXml(renderEntries(procedures.length ? entries.map(replace) : entries,ids,multiline), "Data", encoding);
  };
  const first = render("");
  return parts.some(part => typeof part === "function") ? render(Bun.SHA256.hash(first,"hex").slice(0,8)) : first;
}
