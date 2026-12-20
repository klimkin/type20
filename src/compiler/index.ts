import type { Definition, ToggleDefinition } from "../dsl";
import { lower, validateIdentity } from "./plan";
import { scripts } from "./scripts";

const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function compileToggle(definition: ToggleDefinition) {
  validateIdentity(definition);
  const { id, source } = definition;
  const name = xml(source.name);
  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<document signature="Hero Lab Data">
  <thing id="${id}" name="${name}" compset="InPlay" uniqueness="useronce" description="Toggle the checkbox to change only this label. No character stats change.">
    <fieldval field="pSource" value="${name}"/>
    <fieldval field="pIsOn" value="0"/>
    <tag group="Helper" tag="AdjSpell"/>
    <tag group="OthAdjCat" tag="Spell"/>
    <tag group="Helper" tag="NoIncr"/>
    <eval phase="Render" priority="150000" index="1"><![CDATA[
if (field[pIsOn].value <> 0) then
  field[livename].text = "${source.name} - ON"
else
  field[livename].text = "${source.name} - OFF"
endif
]]></eval>
  </thing>
</document>
`;
}

export function compile(definition: Definition): string {
  if (definition.kind === "toggle") return compileToggle(definition);
  const d = lower(definition);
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
  const ev = (phase: string, priority: number, index: number, body: string) =>
    `    <eval phase="${phase}" priority="${priority}" index="${index}"><![CDATA[\n${body.trim()}\n]]></eval>`;
  const bootstrap = (i: number) => `    <bootstrap thing="${layout.childPrefix}${i}">
      <containerreq phase="First" priority="99">hero#Custom.${layout.tagPrefix}${i}</containerreq>
      <autotag group="Helper" tag="AdjSpell"/>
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
  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<document signature="Hero Lab Data">
  <thing id="${d.id}" name="${name}" compset="InPlay" uniqueness="useronce" description="${help}">
    <fieldval field="pSource" value="${name}"/>
    <fieldval field="pDuration" value="DRAW"/>
    <fieldval field="pMinimum" value="0"/>
    <fieldval field="pMaximum" value="1"/>
    <fieldval field="pIsOn" value="1"/>
    <tag group="Helper" tag="AdjSpell"/>
    <tag group="Helper" tag="AdjNoPlus"/>
    <tag group="Helper" tag="AdjInfo"/>
${rows.map((i) => `    <tag group="Custom" tag="${layout.tagPrefix}${i}" name="${name} row ${i}"/>`).join("\n")}
${rows.map(bootstrap).join("\n")}
${ev("First", 50, 1, show)}
${ev("PreLevel", 9900, 2, init)}
${reference ? ev("PreLevel", 11000, 3, reference) : ""}
${ev("Render", 99999989, reference ? 4 : 3, overview)}
  </thing>
${rows.map(child).join("\n")}
</document>
`;
}
