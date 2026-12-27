import { checkShape, integerInRange } from "./identity";
import { decimal,type CounterCodec } from "./counter";
import { input,type Control } from "./form";
import { decrease, declare, effect, increase, renderEffects, set, stopIf, type Effect, type Effects } from "./effects";
import { eq,gt,le,local,lt,read,Scope,type Numeric,type Test } from "./expressions";
import { mid,replaceCell } from "./collections";
import type { Saved } from "./state";

export type Placement = {
  control: Control; left: Numeric; top: Numeric; width: Numeric | "native"; visible: Numeric;
};
export type Editor = {
  prefix: string; title: string; width: number; height: number;
  content: readonly (Placement | Effect)[];
};
export function place(control: Control,left: Numeric,top: Numeric,width: Placement["width"],visible: Numeric = 1): Placement {
  return { control,left,top,width,visible };
}

export function compileEditor(editor: Editor) {
  checkShape(editor, { prefix: "string", title: "string", width: "value", height: "value", content: "array" }, "Editor");
  const { width, height, content } = editor;
  if (![width,height].every(n => integerInRange(n, 1))) throw Error("Invalid editor dimensions");
  const ids = new Set<string>();
  const controls = content.flatMap(part => {
    if (!("control" in part)) return [];
    checkShape(part, { control: "value", left: "value", top: "value", width: "value", visible: "value" }, "Editor placement");
    const id = part.control.id.toLowerCase();
    if (ids.has(id)) throw Error("Duplicate control: "+id);
    if (part.control.caption) throw Error("Place captions separately in dynamic editors");
    ids.add(id);
    return [input(part.control)];
  });
  if (!controls.length) throw Error("Empty editor");
  const position = renderEffects(content.map(part => {
    if (!("control" in part)) return part;
    const axes = ["left","top","width","visible"] as const;
    return effect(s => axes.flatMap(axis => {
      const value = part[axis];
      return axis === "width" && value === "native" ? [] : [`portal[${part.control.id}].${axis} = ${read(value,s)}`];
    }).join("\n"));
  }),new Scope("position"));
  return { controls,position };
}

export function stepper({ codec = decimal,field,offset,length,max,prepare,id,minimum,canIncrease }: {
  codec?: CounterCodec; field: Saved<string>; offset: number; length: number; max: number; prepare: Effects; id: string; minimum?: Numeric; canIncrease?: Test;
}): Control[] {
  if (!integerInRange(max, 1, codec.max)) throw Error("Invalid counter limit");
  const amount = local("amount"), floor = local("mincount");
  return ([-1,1] as const).map(delta => ({
    kind: "button",id: (delta > 0 ? "inc" : "dec")+id,label: delta > 0 ? "+" : "-",
    actions: [
      declare(amount),...prepare,set(amount,codec.decode(mid(field,offset,1))),
      stopIf(lt(amount,0)),stopIf(gt(amount,max)),stopIf(eq(amount,delta > 0 ? max : 0)),
      ...(delta < 0 && minimum !== undefined ? [declare(floor),set(floor,minimum),stopIf(le(amount,floor))] : []),
      ...(delta > 0 && canIncrease !== undefined ? [stopIf(canIncrease.inverse())] : []),
      delta > 0 ? increase(amount,1) : decrease(amount,1),replaceCell(field,length,offset,codec.encode(amount)),
    ],
  }));
}
