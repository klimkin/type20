import type { Adjustment, SavedCounters } from "../adjustment";
import { input as portal } from "./form";
import { compileEditor } from "./editor";
import { savedState } from "./saved-state";
import type { DataEntry, Entity, Portal } from "./document";

export function ownerEntity(prefix: string): Entity {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,4}$/.test(prefix)) throw Error("Invalid form prefix");
  return ["entity", { id: prefix + "Ent", form: prefix + "Form" }];
}

// A dynamic template receives the owning adjustment as its pick.
export function ownerForm(prefix: string, name: string, width: number, height: number,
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

export function counterEditor(rule: Adjustment): DataEntry[] {
  if (!rule.editor) return [];
  if ("content" in rule.editor) {
    const { prefix,width,height,title } = rule.editor;
    const { controls,position } = compileEditor(rule.editor);
    return ownerForm(prefix,title,width,height,controls,position);
  }
  if ("labels" in rule.editor) return counterList(rule.editor, rule.source.name);
  const { prefix, label, input } = rule.editor;
  if (!rule.inputs?.includes(input)) throw Error("Undeclared editor counter");
  return ownerForm(prefix, rule.source.name, 300, 60, [
    ["portal", { id: "caption", style: "lblNormal" }, ["label", { text: label }]],
    ["portal", { id: "value", style: "incrSimple" }, ["incrementer", { field: "pAdjust" }]],
    ["portal", { id: "reset", style: "actSmall" }, ["action", { action: "trigger", buttontext: "Reset" },
      ["trigger", {}, `field[pAdjust].value = ${input.initial}`]]],
  ], `portal[caption].left = 10
portal[caption].top = 18
portal[value].left = 145
portal[value].top = 14
portal[value].width = 65
portal[reset].left = 218
portal[reset].top = 14
portal[reset].width = 66`);
}

function counterList({ labels, prefix }: SavedCounters, name: string) {
  if (new Set(labels).size !== labels.length || labels.some(label => !label.trim())) throw Error("Expected distinct labels");
  const state = savedState(labels.length);
  const controls: Portal[] = [];
  const positions: string[] = [];
  labels.forEach((text, i) => {
    controls.push(["portal", { id: "name" + i, style: "lblNormal" }, ["label", { text }]],
      ["portal", { id: "val" + i, style: "lblNormal" }, ["label", {}, ["labeltext", {},
        `@text = "?"\n${state.check()}\nvar amount as number\namount = ${state.digit(i)}\n@text = "" & amount`]]],
      ...state.buttons(i, 9).map(portal));
    for (const [key, x, width] of [["name", 10, 142], ["dec", 154, 28], ["val", 190, 20], ["inc", 215, 28]] as const) {
      const p = `portal[${key}${i}]`;
      positions.push(`${p}.left = ${x}\n${p}.width = ${width}\n${p}.top = ${10 + i * 32}`);
    }
  });
  return ownerForm(prefix, name, 260, 20 + labels.length * 32, controls, positions.join("\n"));
}
