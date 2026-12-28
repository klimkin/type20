import { checkShape, integerInRange, type OptionShape } from "./identity";
import type { Portal, DataEntry, Entity } from "./document";
import type { Saved } from "./state";
import { key, read, Scope, type Test, type Selection, type Filter } from "./expressions";
import { renderEffects, type Effects } from "./effects";

type Input =
  | { kind: "info" }
  | { kind: "button"; label: string; large?: boolean; confirm?: string; actions: Effects }
  | { kind: "toggle"; bind: Saved<number>; label: string }
  | { kind: "caption"; text: string; title?: boolean }
  | { kind: "picker"; bind: Selection; component: string; initial?: string; filter?: Filter; visible?: number }
  | { kind: "menu"; bind: Saved<number>; choices: readonly { display: string; value: number }[]; visible?: number }
  | { kind: "counter"; bind: Saved<number> }
  | { kind: "edit"; bind: Saved<string>; maxLength?: number }
  | { kind: "label"; body: Effects; warning?: boolean };
export type Control = Input & {
  id: string; caption?: { id: string; text: string; showInvalid?: boolean; left?: number; top?: number };
};
type Axis = number | { relativeTo: string; edge: "left" | "right" | "top" | "width"; offset?: number };
export type Row = {
  controls: readonly Control[]; top: Axis; left: Axis; width?: number; gap?: number; equalWidth?: boolean;
};
export type Visibility = { hide: readonly Control[]; when: Test };
export type Form = {
  id: string; title: string; template: string; panel: string;
  width: number; height: number; rows: readonly Row[];
  visibility?: readonly Visibility[]; order?: readonly Control[];
  purchase?: { template: string; bootstrap: string };
};

// Purchase forms and dynamic editors share these controls. Validate the
// active variant so e.g. a misspelled confirmation never becomes a one-click action.
const common = { kind: "string", id: "string", caption: "value?" } as const;
const controlShapes = {
  info: common,
  button: { ...common, label: "string", large: "boolean?", confirm: "string?", actions: "array" },
  toggle: { ...common, bind: "value", label: "string" },
  caption: { ...common, text: "string", title: "boolean?" },
  picker: { ...common, bind: "value", component: "string", initial: "string?", filter: "value?", visible: "value?" },
  menu: { ...common, bind: "value", choices: "array", visible: "value?" },
  counter: { ...common, bind: "value" },
  edit: { ...common, bind: "value", maxLength: "value?" },
  label: { ...common, body: "array", warning: "boolean?" },
} satisfies { [K in Control["kind"]]: OptionShape<Extract<Control, { kind: K }>> };

export function input(c: Control): Portal {
  if (!Object.hasOwn(controlShapes, c.kind)) throw Error("Unknown editor control: " + c.kind);
  const label = "Editor control " + c.id;
  checkShape(c, controlShapes[c.kind], label);
  if (c.caption) checkShape(c.caption, { id: "string", text: "string", showInvalid: "boolean?", left: "value?", top: "value?" },
    label + " caption");
  if ("visible" in c && c.visible !== undefined && !integerInRange(c.visible, 1)) throw Error(label + " — Invalid visible count");
  const id = key(c.id);
  switch (c.kind) {
    // With an empty mouseinfo Classic uses the owning record's description.
    case "info": return ["portal",{ id,style: "actInfo" },["action",{ action: "info" }],["mouseinfo",{}]];
    case "button":
      if (c.confirm !== undefined && !c.confirm.trim()) throw Error(label + " — Expected confirmation text");
      if (!c.actions.length) throw Error("Empty button: "+id);
      return ["portal",{ id,style: c.large ? "actBig" : "actSmall" },["action",{ action: "trigger",buttontext: c.label,
        ...(c.confirm && { confirm: c.confirm }) },["trigger",{},renderEffects(c.actions,new Scope("trigger"))]]];
    case "toggle": return ["portal",{ id,style: "chkNormal" },["checkbox",{ field: key(c.bind.id),message: c.label }]];
    case "caption": return ["portal",{ id,style: c.title ? "lblTitle" : "lblNormal" },
      ["label",{ text: c.text,...(c.title && { istitle: "yes" }) }]];
    case "picker": {
      const attrs = { field: key(c.bind.id),component: key(c.component),...(c.initial && { defthing: key(c.initial) }),
        maxvisible: c.visible ?? 6,usepicks: "hero" };
      return ["portal",{ id,style: "menuNormal" },c.filter
        ? ["menu_things",attrs,["candidate",{},read(c.filter,new Scope())]] : ["menu_things",attrs]];
    }
    case "menu":
      for (const choice of c.choices) checkShape(choice, { display: "string", value: "value" }, label + " choice");
      if (!c.choices.length || new Set(c.choices.map(c => c.value)).size !== c.choices.length ||
          c.choices.some(c => !Number.isFinite(c.value))) throw Error("Invalid menu choices");
      return ["portal",{ id,style: "menuNormal" },["menu_literal",{ field: key(c.bind.id),maxvisible: c.visible ?? 6 },
        ...c.choices.map(choice => ["choice",choice] as const)]];
    case "counter": return ["portal",{ id,style: "incrSimple" },["incrementer",{ field: key(c.bind.id) }]];
    case "edit":
      if (c.maxLength !== undefined && !integerInRange(c.maxLength, 1)) throw Error(label + " — Invalid maxLength");
      return ["portal",{ id,style: "editNormal" },["edit",{ field: key(c.bind.id),
      ...(c.maxLength !== undefined && { maxlength: c.maxLength }) }]];
    case "label": return ["portal",{ id,style: c.warning ? "lblWarning" : "lblNormal" },
      ["label",{},["labeltext",{},renderEffects(c.body,new Scope("label"))]]];
  }
}

function position({ rows,visibility }: Form) {
  const placed = new Set<string>();
  const lines: string[] = [];
  const portal = (id: string) => "portal["+key(id)+"]";
  function axis(value: Axis): string {
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw Error("Invalid position");
      return String(value);
    }
    checkShape(value, { relativeTo: "string", edge: "string", offset: "value?" }, "Editor position");
    if (!["left", "right", "top", "width"].includes(value.edge)) throw Error("Invalid editor edge: " + value.edge);
    if (!placed.has(value.relativeTo)) throw Error("Unplaced control: "+value.relativeTo);
    const n = value.offset ?? 0;
    return portal(value.relativeTo)+"."+value.edge+(n ? (n > 0 ? " + " : " - ")+axis(Math.abs(n)) : "");
  }
  for (const row of rows) {
    const { controls,width,equalWidth } = row;
    if (!controls.length) throw Error("Empty form row");
    const first = portal(controls[0]!.id);
    controls.forEach(({ id,caption },i) => {
      const p = portal(id);
      const previous = i ? portal(controls[i-1]!.id) : undefined;
      const size = width === undefined ? [] : [p+".width = "+(previous && equalWidth ? first+".width" : axis(width))];
      const y = p+".top = "+(previous ? (equalWidth ? first : previous)+".top" : axis(row.top));
      lines.push(...(previous && equalWidth ? [y,...size] : [...size,y]),
        p+".left = "+(previous ? previous+".right + "+axis(row.gap ?? 20) : axis(row.left)));
      placed.add(id);
      if (caption) {
        lines.push(portal(caption.id)+".top = "+axis({ relativeTo: id,edge: "top",offset: caption.top ?? -20 }),
          portal(caption.id)+".left = "+axis({ relativeTo: id,edge: "left",offset: caption.left ?? 0 }));
      }
    });
  }
  for (const group of visibility ?? []) {
    checkShape(group, { hide: "array", when: "value" }, "Editor visibility");
    lines.push("if ("+read(group.when,new Scope("position"))+") then");
    for (const control of group.hide) {
      if (!placed.has(control.id)) throw Error("Unknown control: "+control.id);
      lines.push("  "+portal(control.id)+".visible = 0");
    }
    lines.push("endif");
  }
  return lines.join("\n");
}

export type FixedTable = {
  id: string; component: string; template: string; filter: Filter;
  left: number; top: number; width: number; height: number;
};

// The dynamic template receives its owner as the active pick. Purchase
// forms also reserve a title portal above the template.
export function formSections(spec: {
  template: string; name: string; component: string; layout: string;
  panel: string; panelName: string; entity: string; width: number; height: number;
  portals: Portal[]; position: string; heading?: string;
  tables?: readonly FixedTable[];
}): DataEntry[] {
  const { template, name, component, layout, panel, panelName, entity, width, height, portals, position, heading } = spec;
  if (portals.length > 100) throw Error(name+" has "+portals.length+" controls. Hero Lab allows up to 100 per template.");
  const title = heading ? `portal[${heading}].width = ${width}\n` : "";
  const tables = spec.tables ?? [];
  const positions = tables.map(({id,left,top,width,height}) =>
    `\nportal[${id}].left = ${left}\nportal[${id}].top = ${top}\nportal[${id}].width = ${width}\nportal[${id}].height = ${height}`).join("");
  return [
    ...tables.map(({id,component,template,filter}) => ["portal",{id,style:"tblInvis"},
      ["table_fixed",{component,showtemplate:template,scrollable:"no"},
        ["list",{},read(filter,new Scope("position"))]]] as const),
    ["template", { id: template, name, compset: key(component) }, ...portals, ["position", {}, position]],
    ["layout", { id: layout }, ...(heading ? [["portalref", { portal: heading }] as const] : []),
      ...tables.map(({id},i) => ["portalref",{portal:id,taborder:i+1}] as const),
      ["templateref", { template, dynamic: "yes" }],
      ["position", {}, `${title}width = ${width}\nheight = ${height}${positions}`]],
    ["panel", { id: panel, name: panelName, entity }, ["layoutref", { layout }],
      ["position", {}, `perform layout[${layout}].render\nwidth = layout[${layout}].width\nheight = layout[${layout}].height`]],
  ];
}

export function compileForm(form: Form,component: string): { entity: Entity; controls: DataEntry[] } {
  checkShape(form, {
    id: "string", title: "string", template: "string", panel: "string", width: "value", height: "value", rows: "array",
    visibility: "array?", order: "array?", purchase: "value?",
  }, "Editor");
  if (form.purchase) checkShape(form.purchase, { template: "string", bootstrap: "string" }, "Purchase record IDs");
  for (const row of form.rows) checkShape(row, {
    controls: "array", top: "value", left: "value", width: "value?", gap: "value?", equalWidth: "boolean?",
  }, "Editor row");
  const id = key(form.id),entity = key("g"+id),panel = key("p"+id),layout = key("l"+id);
  const controls = form.rows.flatMap(r => r.controls);
  const order = form.order ?? controls;
  if (!controls.length || order.length !== controls.length || new Set(order).size !== order.length ||
      !controls.every(c => order.includes(c))) throw Error("Invalid form order");
  if (![form.width,form.height].every(n => integerInRange(n, 1))) throw Error("Invalid form size");
  const portals: Portal[] = [];
  const bindings = new Set<string>(),ids = new Set<string>();
  for (const control of order) {
    if ("bind" in control) {
      const name = control.bind.id.toLowerCase();
      if (bindings.has(name)) throw Error("Duplicate state binding: "+name);
      bindings.add(name);
    }
    const label = control.caption;
    if (label) portals.push(["portal",{ id: key(label.id),style: "lblNormal",...(label.showInvalid && { showinvalid: "yes" }) },
      ["label",{ text: label.text }]]);
    portals.push(input(control));
  }
  for (const [,attrs] of portals) {
    const name = attrs.id.toLowerCase();
    if (ids.has(name)) throw Error("Duplicate control: "+name);
    ids.add(name);
  }
  return {
    entity: ["entity",{ id: entity,form: panel,...(form.purchase && { thingbuytemplate: key(form.purchase.template) }) },
      ...(form.purchase ? [["bootstrap",{ thing: key(form.purchase.bootstrap) }] as const] : [])],
    controls: [
      ["portal",{ id,style: "lblTitle" },["label",{ text: form.title,istitle: "yes" }]],
      ...formSections({ template: id, name: form.template, component, layout, panel, panelName: form.panel,
        entity, width: form.width, height: form.height, portals, position: position(form), heading: id }),
    ],
  };
}
