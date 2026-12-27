import type { Collection, Component, DefinitionFilter, Filter } from "./references";
import { checkShape, checkDictionary, describeInput } from "./identity";

// A misspelled property becomes undefined in a direct Bun build.
export function checkTarget(target: unknown, operation: string) {
  if (target == null) throw Error("Missing target for " + operation + ". Check the target name. Received " + describeInput(target));
  if (typeof target !== "object") throw Error("Invalid target for " + operation + ", received " + describeInput(target));
}

export function pickType<K extends string>(pick: { from: { type: K } } | { type: K }): K {
  checkTarget(pick, "a pick lookup");
  return "from" in pick ? pick.from.type : pick.type;
}

export function checkFilter(type: string, filter: Filter) {
  checkShape(filter, { type: "string", group: "string", tag: "string", exclude: "boolean?" }, "Pick filter");
  if (filter.type !== type) throw Error("Expected a " + type + " filter, received " + filter.type);
}

const componentShape = { type: "string", component: "string", menu: "string?" } as const;

// Definition and bootstrap queries accept a component, without pick filters.
export function checkComponent(source: string | Component) {
  if (typeof source !== "string") checkShape(source, componentShape, "Query component");
}

export function definitionGroups({ groups = {} }: DefinitionFilter) {
  checkDictionary(groups, "Definition filter groups");
  const entries = Object.entries(groups);
  for (const [group, tags] of entries) {
    if (!Array.isArray(tags)) throw Error("Expected an array of tags for " + group + ", received " + describeInput(tags));
  }
  return entries;
}

export function checkCollection(from: Collection) {
  checkShape(from, { ...componentShape, filters: "array?", minion: "value?", gizmo: "value?" }, "Collection");
  for (const filter of from.filters ?? []) checkFilter(from.type, filter);
}
