import { inspect } from "../adjustment/nodes";
import { checkShape, describeInput } from "../compiler/identity";
import type { Adjustment, SavedCounters } from "../adjustment";
import { declare,procedure,set } from "../compiler/effects";
import { compileProcedure } from "../compiler/program";
import { digit,mid } from "../compiler/collections";
import { format,labelText,local } from "../compiler/expressions";
import { state } from "./state";
import { compileEditor,place,sharedStepper,type Editor } from "../compiler/editor";
import { savedState } from "../compiler/saved-state";
import { formSections,type FixedTable } from "../compiler/form";
import type { DataEntry, Entity } from "../compiler/document";

export function ownerEntity(prefix: string): Entity {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,4}$/.test(prefix)) throw Error("Invalid form prefix: " + describeInput(prefix));
  return ["entity", { id: prefix + "Ent", form: prefix + "Form" }];
}

export function renderEditor(editor: Editor, tables: readonly FixedTable[] = []) {
  const { prefix, title, width, height } = editor;
  const { controls, position, positionScope } = compileEditor(editor);
  const [, { id: entity, form }] = ownerEntity(prefix);
  return formSections({ template: prefix + "Body", name: title, component: "InPlay", layout: prefix + "View",
    panel: form, panelName: title, entity, width, height, portals: controls, position, positionScope, tables });
}

export function counterEditor(rule: Adjustment): DataEntry[] {
  if (!rule.editor) return [];
  if ("content" in rule.editor) return renderEditor(rule.editor);
  if ("labels" in rule.editor) {
    checkShape(rule.editor, { prefix: "string", labels: "array" }, "Adjustment editor");
    return counterList(rule.editor, rule.source.name);
  }
  checkShape(rule.editor, { prefix: "string", label: "string", input: "value" }, "Adjustment editor");
  const { prefix,label,input } = rule.editor;
  if (!rule.inputs?.includes(input)) throw Error("Undeclared editor input: " + describeInput(input));
  return renderEditor({ prefix,title: rule.source.name,width: 300,height: 60,content: [
    place({ kind: "caption",id: "caption",text: label },10,18,130),
    place({ kind: "counter",id: "value",bind: state.adjustment },145,14,65),
    place({ kind: "button",id: "reset",label: "Reset",actions: [set(state.adjustment,inspect(input).initial)] },218,14,66),
  ] });
}

function counterList({ labels, prefix }: SavedCounters, name: string) {
  if (!labels.length || new Set(labels).size !== labels.length || labels.some(label => typeof label !== "string" || !label.trim()))
    throw Error("Expected distinct labels, received " + JSON.stringify(labels));
  const layout = savedState(labels.length);
  const {backing,empty,fields} = layout;
  const step = sharedStepper(prefix+"Step",{field:backing,length:empty.length,max:9},[layout.init,...layout.verify]);
  const display = procedure(prefix+"Label",{cellIndex:"number"},({cellIndex}) => {
    const amount = local("amount");
    return [set(labelText,"?"),...layout.verify,declare(amount),set(amount,digit(mid(backing,cellIndex,1))),
      set(labelText,format("",amount))];
  },"label");
  return [compileProcedure(step.definition),compileProcedure(display.definition),
    ...renderEditor({ prefix,title: name,width: 260,height: 20+labels.length*32,
    content: labels.flatMap((text,i) => {
      const cellIndex = fields.counts.start+i,y = 10+i*32;
      return [
        place({ kind: "caption",id: "name"+i,text },10,y,142),
        place({ kind: "label",id: "val"+i,body: [display.invoke({cellIndex})] },190,y,20),
        ...step.buttons(String(i),cellIndex).map((button,k) => place(button,154+k*61,y,28)),
      ];
    }),
  })];
}
