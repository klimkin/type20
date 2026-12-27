import type { Collection, Component, Filter } from "./references";
import { checkShape } from "./identity";

export function checkFilter(type: string, filter: Filter) {
  checkShape(filter, { type: "string", group: "string", tag: "string", exclude: "boolean?" }, "Pick filter");
  if (filter.type !== type) throw Error("Expected a " + type + " filter, received " + filter.type);
}

const componentShape = { type: "string", component: "string", menu: "string?" } as const;

// Definition and bootstrap queries accept a component, without pick filters.
export function checkComponent(source: string | Component) {
  if (typeof source !== "string") checkShape(source, componentShape, "Query component");
}

export function checkCollection(from: Collection) {
  checkShape(from, { ...componentShape, filters: "array?", minion: "value?", gizmo: "value?" }, "Collection");
  for (const filter of from.filters ?? []) checkFilter(from.type, filter);
}
