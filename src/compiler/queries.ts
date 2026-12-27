import type { Collection, Component, Filter } from "./references";
import { checkOptions, checkShape } from "./identity";

export function checkFilter(type: string, filter: Filter) {
  checkShape(filter, { type: "string", group: "string", tag: "string", exclude: "boolean?" }, "Pick filter");
  if (filter.type !== type) throw Error("Expected a " + type + " filter, received " + filter.type);
}

const componentKeys = ["type", "component", "menu"] as const;

// Definition and bootstrap queries accept a component, without pick filters.
export function checkComponent(source: string | Component) {
  if (typeof source !== "string") checkOptions(source, componentKeys, "Query component");
}

export function checkCollection(from: Collection) {
  checkOptions(from, [...componentKeys, "filters", "minion", "gizmo"], "Collection");
  if (from.filters !== undefined && !Array.isArray(from.filters)) throw Error("Expected a list of filters");
  for (const filter of from.filters ?? []) checkFilter(from.type, filter);
}
