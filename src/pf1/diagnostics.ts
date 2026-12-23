import type { Adjustment } from "../adjustment";
import { identifier,integer } from "./validation";
import type { ToggleDefinition } from "../dsl";
import type { Thing,ThingPart } from "../compiler/document";
import { validateIdentity } from "../compiler/identity";
import { compilePrograms,scheduled } from "../compiler/program";
import { absent,numberField,textField,timing,loading,format,compareText,present,trimStart } from "../compiler/expressions";
import { append,debug,choose,set,allowEdits,stopIf,when } from "../compiler/effects";
import { same,left,length } from "../compiler/collections";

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

export function toggleThing(definition: ToggleDefinition, revision: string): Thing {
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

export function storageTrial(rule: Adjustment): Adjustment {
  if (rule.programs?.length || rule.setup?.length) throw Error("Storage trials cannot run additional programs");
  const entries = Object.entries(rule.storageTrial!);
  if (!entries.length || rule.effects.length || rule.grants.length || rule.inputs || rule.gizmo || rule.polyForm || rule.minion || rule.profiles)
    throw Error("Expected an isolated storage trial");
  const write = [stopIf(present(loading)),stopIf(absent(numberField("pIsOn"))),allowEdits];
  const title = textField("livename"),read = [set(title,"Stored")];
  for (const [field,value] of entries) {
    identifier(field);
    if (typeof value === "string") {
      if (!/^[a-zA-Z0-9]+$/.test(value)) throw Error("Expected an alphanumeric marker");
      write.push(set(textField(field),value));
      read.push(append(title,format(" ",length(textField(field)))));
    } else {
      write.push(set(numberField(field),Number(integer(value))));
      read.push(append(title,format(" ",numberField(field))));
    }
  }
  return { ...rule,initiallyEnabled: false,help: Object.keys(rule.storageTrial!).join(" "),
    setup: [scheduled("PreLevel",9900,write,1),scheduled("Render",150000,read,2)] };
}
