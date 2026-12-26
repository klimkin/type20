import { checkOptions } from "../compiler/identity";
import type { Adjustment, SavedCounters } from "../adjustment";
import { declare,set } from "../compiler/effects";
import { format,labelText,local } from "../compiler/expressions";
import { state } from "./state";
import { compileEditor,place,type Editor } from "../compiler/editor";
import { savedState } from "../compiler/saved-state";
import type { DataEntry, Entity, Portal } from "../compiler/document";

export function ownerEntity(prefix: string): Entity {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,4}$/.test(prefix)) throw Error("Invalid form prefix");
  return ["entity", { id: prefix + "Ent", form: prefix + "Form" }];
}

// A dynamic template receives the owning adjustment as its pick.
function ownerForm(prefix: string, name: string, width: number, height: number,
  portals: Portal[], position: string): DataEntry[] {
  const [, { id: entity, form }] = ownerEntity(prefix);
  const template = prefix + "Body", layout = prefix + "View";
  return [
    ["template", { id: template, name, compset: "InPlay" }, ...portals, ["position", {}, position]],
    ["layout", { id: layout }, ["templateref", { template, dynamic: "yes" }],
      ["position", {}, `width = ${width}\nheight = ${height}`]],
    ["panel", { id: form, name, entity }, ["layoutref", { layout }],
      ["position", {}, `perform layout[${layout}].render
width = layout[${layout}].width
height = layout[${layout}].height`]],
  ];
}

export function renderEditor(editor: Editor) {
  const { prefix,title,width,height } = editor;
  const { controls,position } = compileEditor(editor);
  return ownerForm(prefix,title,width,height,controls,position);
}

export function counterEditor(rule: Adjustment): DataEntry[] {
  if (!rule.editor) return [];
  const keys = "content" in rule.editor ? ["title", "width", "height", "content"] :
    "labels" in rule.editor ? ["labels"] : ["label", "input"];
  checkOptions(rule.editor, ["prefix", ...keys], "Adjustment editor");
  if ("content" in rule.editor) return renderEditor(rule.editor);
  if ("labels" in rule.editor) return counterList(rule.editor, rule.source.name);
  const { prefix,label,input } = rule.editor;
  if (!rule.inputs?.includes(input)) throw Error("Undeclared editor counter");
  return renderEditor({ prefix,title: rule.source.name,width: 300,height: 60,content: [
    place({ kind: "caption",id: "caption",text: label },10,18,130),
    place({ kind: "counter",id: "value",bind: state.adjustment },145,14,65),
    place({ kind: "button",id: "reset",label: "Reset",actions: [set(state.adjustment,input.initial)] },218,14,66),
  ] });
}

function counterList({ labels, prefix }: SavedCounters, name: string) {
  if (new Set(labels).size !== labels.length || labels.some(label => !label.trim())) throw Error("Expected distinct labels");
  const { layout,buttons } = savedState(labels.length);
  return renderEditor({ prefix,title: name,width: 260,height: 20+labels.length*32,
    content: labels.flatMap((text,i) => {
      const amount = local("amount"),y = 10+i*32;
      return [
        place({ kind: "caption",id: "name"+i,text },10,y,142),
        place({ kind: "label",id: "val"+i,body: [
          set(labelText,"?"),...layout.verify,declare(amount),set(amount,layout.fields.counts.at(i)),set(labelText,format("",amount)),
        ] },190,y,20),
        ...buttons(i,9).map((button,k) => place(button,154+k*61,y,28)),
      ];
    }),
  });
}
