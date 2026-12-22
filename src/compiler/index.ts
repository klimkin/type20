import type { Definition, ToggleDefinition } from "../dsl";
import { lower, validateIdentity, type Plan } from "./plan";
import { scripts } from "./scripts";
import { adjustmentEntries } from "./adjustment";
import { counterEditor, ownerEntity } from "./owner-form";

import { poolEntries, poolStructure } from "./pools";

import { type DataEntry, type Thing, type ThingPart, dataFile, structureFile, escapeXml as xml, renderEntries, reserve } from "./document";
export { dataFile, structureFile, type DataEntry, type Entity, type Portal, type Thing, type ThingPart } from "./document";

type Data = Definition | ReturnType<typeof dataFile>;
export type Input = Data | readonly Data[] | ReturnType<typeof structureFile>;

const ev = (phase: string, priority: number, index: number, body: string) =>
  `    <eval phase="${phase}" priority="${priority}" index="${index}"><![CDATA[\n${body.trim()}\n]]></eval>`;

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
  const label = `if (field[pIsOn].value <> 0) then
  field[livename].text = "${source.name} - ON"
else
  field[livename].text = "${source.name} - OFF"
endif`;
  const tasks: ThingPart[] = [];
  if (revision !== undefined) {
    const trace = `debug "T20 ${revision} ${id} " & state.timing & " load=" & state.isload & " on=" & field[pIsOn].value`;
    // The external reader can sample Source between phases, so publish at Render.
    const sample = `& ":" & state.isload & field[pIsOn].value`;
    tasks.push(["eval", { phase: "First", priority: 50, index: 1 }, `${trace}
field[abText].text = "T20:${revision}" ${sample}`]);
    tasks.push(["eval", { phase: "PreLevel", priority: 9900, index: 2 }, `${trace}
field[abText].text = field[abText].text ${sample}`]);
    tasks.push(["eval", { phase: "Render", priority: 150000, index: 3 }, `${label}
${trace} & " label=" & field[livename].text
field[abText].text = field[abText].text ${sample}
field[abText].text = field[abText].text & ":" & right(field[livename].text,length(field[livename].text)-${source.name.length + 3})
if (compare(field[pSource].text,"${source.name}") <> 0) then
  doneif (compare(left(field[pSource].text,4),"T20:") <> 0)
endif
doneif (compare(field[pSource].text,field[abText].text) = 0)
trustme
field[pSource].text = field[abText].text`]);
  } else {
    tasks.push(["eval", { phase: "Render", priority: 150000, index: 1 }, label]);
  }
  return tasks;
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
    reserve(reserved, "thing", plan.id);
    for (const i of plan.slots) {
      reserve(reserved, "thing", plan.layout.childPrefix + i);
      reserve(reserved, "Custom tag", plan.layout.tagPrefix + i);
    }
    return rowsXml(plan);
  });
  const encoding = definitions.some(d => d.kind === "data" || d.kind === "adjustment" || d.kind === "rows" && d.layout?.kind === "pools")
    ? "UTF-8" : "ISO-8859-1";
  const render = (revision: string) => {
    const ids = new Set(reserved);
    // Hero Lab requires one ordered set of sections even across multiple modules.
    const sections = ["fileinfo", "procedure", "thing", "portal", "template", "layout", "panel"];
    const entries: (DataEntry | string)[] = [];
    for (const part of parts) {
      const result = typeof part === "function" ? part(revision) : part;
      if (typeof result === "string") entries.push(result);
      else {
        if (!result.length) throw new Error("Empty Hero Lab document");
        entries.push(...result);
      }
    }
    const section = (e: DataEntry | string) => sections.indexOf(typeof e === "string" ? "thing" : e[0]);
    if (parts.length > 1) entries.sort((a, b) => section(a) - section(b));
    const body = entries.map(e => typeof e === "string" ? e : renderEntries([e], ids));
    return documentXml(body.join("\n"), "Data", encoding);
  };
  const first = render("");
  const stamped = definitions.some(d => d.kind === "toggle" && d.trace ||
    d.kind === "data" && typeof d.entries === "function");
  return stamped ? render(Bun.SHA256.hash(first, "hex").slice(0, 8)) : first;
}

function rowsXml(d: Plan) {
  const { n, layout, slots: rows } = d;
  const { init, reference, show, overview, transition, apply, label } = scripts(d);
  const name = xml(d.source.name);
  const usage =
    "Check a READY row to apply it. Uncheck to spend it. ONGOING rows stay on while enabled.";
  const help = xml(
    [
      `${n} rows. Counter 0 shows live rows, 1 includes history.`,
      usage,
      d.endWhen === "manual" ? "Remove manually." : "Ends when all one-use rows are spent.",
      d.source.help,
    ]
      .filter(Boolean)
      .join(" "),
  );
  const bootstrap = (i: number) => `    <bootstrap thing="${layout.childPrefix}${i}">
      <containerreq phase="First" priority="99">hero#Custom.${layout.tagPrefix}${i}</containerreq>
      <autotag group="Helper" tag="${d.helper}"/>
    </bootstrap>`;
  const child = (
    i: number,
  ) => `  <thing id="${layout.childPrefix}${i}" name="${name} slot ${i}" compset="InPlay" description="${usage}">
    <fieldval field="pSource" value="${name}"/>
    <fieldval field="pIsOn" value="0"/>
    <tag group="Helper" tag="NoIncr"/>
    <tag group="Helper" tag="AdjInfo"/>
${ev("PreLevel", 9900 + i, 1, transition(i))}
${ev("PreLevel", 10000 + i, 2, apply(i))}
${ev("Render", 99999989 + i, 3, label(i))}
  </thing>`;
  return `  <thing id="${d.id}" name="${name}" compset="InPlay" uniqueness="useronce" description="${help}">
    <fieldval field="pSource" value="${name}"/>
    <fieldval field="pDuration" value="DRAW"/>
    <fieldval field="pMinimum" value="0"/>
    <fieldval field="pMaximum" value="1"/>
    <fieldval field="pIsOn" value="1"/>
    <tag group="Helper" tag="${d.helper}"/>
    <tag group="Helper" tag="AdjNoPlus"/>
    <tag group="Helper" tag="AdjInfo"/>
${rows.map((i) => `    <tag group="Custom" tag="${layout.tagPrefix}${i}" name="${name} row ${i}"/>`).join("\n")}
${rows.map(bootstrap).join("\n")}
${ev("First", 50, 1, show)}
${ev("PreLevel", 9900, 2, init)}
${reference ? ev("PreLevel", 11000, 3, reference) : ""}
${ev("Render", 99999989, reference ? 4 : 3, overview)}
  </thing>
${rows.map(child).join("\n")}`;
}
