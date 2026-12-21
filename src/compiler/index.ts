import type { Definition, ToggleDefinition } from "../dsl";
import { lower, validateIdentity, type Plan } from "./plan";
import { scripts } from "./scripts";

const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const ev = (phase: string, priority: number, index: number, body: string) =>
  `    <eval phase="${phase}" priority="${priority}" index="${index}"><![CDATA[\n${body.trim()}\n]]></eval>`;

function documentXml(body: string) {
  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<document signature="Hero Lab Data">
${body}
</document>
`;
}

function toggleXml(definition: ToggleDefinition, revision?: string) {
  const { id, source } = definition;
  const name = xml(source.name);
  const label = `if (field[pIsOn].value <> 0) then
  field[livename].text = "${source.name} - ON"
else
  field[livename].text = "${source.name} - OFF"
endif`;
  const tasks = [];
  if (revision !== undefined) {
    const trace = `debug "T20 ${revision} ${id} " & state.timing & " load=" & state.isload & " on=" & field[pIsOn].value`;
    // Assemble one snapshot per evaluation. Only publish the completed record to Source.
    const sample = `& ":" & state.isload & field[pIsOn].value`;
    tasks.push(ev("First", 50, 1, `${trace}
field[abText].text = "T20:${revision}" ${sample}`));
    tasks.push(ev("PreLevel", 9900, 2, `${trace}
field[abText].text = field[abText].text ${sample}`));
    tasks.push(ev("Render", 150000, 3, `${label}
${trace} & " label=" & field[livename].text
field[abText].text = field[abText].text ${sample}
field[abText].text = field[abText].text & ":" & right(field[livename].text,length(field[livename].text)-${source.name.length + 3})
if (compare(field[pSource].text,"${source.name}") <> 0) then
  doneif (compare(left(field[pSource].text,4),"T20:") <> 0)
endif
doneif (compare(field[pSource].text,field[abText].text) = 0)
trustme
field[pSource].text = field[abText].text`));
  } else {
    tasks.push(ev("Render", 150000, 1, label));
  }
  return `  <thing id="${id}" name="${name}" compset="InPlay" uniqueness="useronce" description="Toggle the checkbox to change only this label. No character stats change.">
    <fieldval field="pSource" value="${name}"/>
    <fieldval field="pIsOn" value="0"/>
    <tag group="Helper" tag="AdjSpell"/>
    <tag group="OthAdjCat" tag="Spell"/>
    <tag group="Helper" tag="NoIncr"/>
${tasks.join("\n")}
  </thing>`;
}

export function compile(input: Definition | readonly Definition[]): string {
  const definitions = "kind" in input ? [input] : input;
  if (!definitions.length) throw new Error("Empty Hero Lab bundle");
  const things = new Set<string>();
  const tags = new Set<string>();
  function reserve(ids: Set<string>, id: string) {
    const key = id.toLowerCase();
    if (ids.has(key)) throw new Error(`Duplicate ${ids === things ? "thing" : "Custom tag"}: ${id}`);
    ids.add(key);
  }
  const parts = definitions.map(definition => {
    reserve(things, definition.id);
    if (definition.kind === "toggle") {
      validateIdentity(definition);
      return (revision: string) => toggleXml(definition, definition.trace ? revision : undefined);
    }
    const plan = lower(definition);
    for (const i of plan.slots) {
      reserve(things, plan.layout.childPrefix + i);
      reserve(tags, plan.layout.tagPrefix + i);
    }
    const body = rowsXml(plan);
    return () => body;
  });
  // A change to any sibling must invalidate the diagnostic toggle's build marker.
  const render = (revision: string) => documentXml(parts.map(part => part(revision)).join("\n"));
  const xml = render("");
  if (!definitions.some(d => d.kind === "toggle" && d.trace)) return xml;
  return render(Bun.SHA256.hash(xml, "hex").slice(0, 8));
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
