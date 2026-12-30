import { checkShape, integerInRange, type NonEmpty } from "./identity";
import { decimal,type CounterCodec } from "./counter";
import { input,type Control } from "./form";
import { allowEdits, declare, effect, increase, procedure, renderEffects, set, stopIf, type Effect, type Effects } from "./effects";
import { expr,gt,key,local,lt,read,Scope,type Numeric,type Test } from "./expressions";
import { mid,replaceCell } from "./collections";
import type { Saved } from "./state";

export type Placement = {
  control: Control; left: Numeric; top: Numeric; width: Numeric | "native"; visible: Numeric;
};
export type Editor = {
  prefix: string; title: string; width: number; height: number;
  content: readonly (Placement | Effect)[];
};
type Choices = Extract<Control, { kind: "menu" }>["choices"];
export function place<const A extends Effects, const M extends Choices>(
  control: Control & { actions?: NonEmpty<A>; choices?: NonEmpty<M> },
  left: Numeric,top: Numeric,width: Placement["width"],visible: Numeric = 1,
): Placement {
  return { control,left,top,width,visible };
}

// Classic sizes static captions with the current font before positioning.
export const portalWidth = (control: Control) => expr<number>(() => "portal["+key(control.id)+"].width");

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
  const positionScope = new Scope("position");
  const position = renderEffects(content.map(part => {
    if (!("control" in part)) return part;
    const axes = ["left","top","width","visible"] as const;
    return effect(s => axes.flatMap(axis => {
      const value = part[axis];
      return axis === "width" && value === "native" ? [] : [`portal[${part.control.id}].${axis} = ${read(value,s)}`];
    }).join("\n"));
  }),positionScope);
  return { controls,position,positionScope };
}

type CounterField = { codec?: CounterCodec; field: Saved<string>; length: number; max: number };
type ButtonLimits = { minimum?: Numeric; canIncrease?: Test };

function change({codec = decimal,field,length,max}: CounterField,offset: Numeric,delta: Numeric,minimum: Numeric) {
  if (!integerInRange(max, 1, codec.max)) throw Error("Invalid counter limit");
  const amount = local("amount");
  return [
    declare(amount),set(amount,codec.decode(mid(field,offset,1))),
    stopIf(lt(amount,0)),stopIf(gt(amount,max)),increase(amount,delta),
    stopIf(lt(amount,0)),...(minimum === 0 ? [] : [stopIf(lt(amount,minimum))]),stopIf(gt(amount,max)),
    replaceCell(field,length,offset,codec.encode(amount)),
  ];
}

function buttons(id: string,limits: ButtonLimits,prepare: Effects,edit: (delta: number,floor: Numeric) => Effects): Control[] {
  return ([-1,1] as const).map(delta => ({
    kind: "button",id: (delta > 0 ? "inc" : "dec")+id,label: delta > 0 ? "+" : "-",
    actions: [
      ...prepare,
      ...(delta > 0 && limits.canIncrease ? [stopIf(limits.canIncrease.inverse())] : []),
      ...edit(delta,delta < 0 ? limits.minimum ?? 0 : 0),
    ],
  }));
}

export function stepper(spec: CounterField & ButtonLimits & {offset: number; prepare: Effects; id: string}) {
  return buttons(spec.id,spec,spec.prepare,(delta,floor) => {
    if (typeof floor === "number") return change(spec,spec.offset,delta,floor);
    const minimum = local("mincount");
    return [declare(minimum),set(minimum,floor),...change(spec,spec.offset,delta,minimum)];
  });
}

export function sharedStepper(id: string,spec: CounterField,guard: Effects) {
  // Pick procedures do not inherit the calling button's write access.
  const edit = procedure(id,{stepAt:"number",stepBy:"number",stepMin:"number"},({stepAt,stepBy,stepMin}) =>
    [allowEdits,...guard,...change(spec,stepAt,stepBy,stepMin)]);
  return {
    definition: edit.definition,
    buttons(key: string,stepAt: number,prepare: Effects = [],limits: ButtonLimits = {}) {
      return buttons(key,limits,prepare,(stepBy,stepMin) => [edit.invoke({stepAt,stepBy,stepMin})]);
    },
  };
}
