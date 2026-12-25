import { ruleLabel } from "../compiler/identity";

type Rule = { id: string; name: string };

// Single-file builds skip type checking. Only declared keys are valid names.
export function lookup<T extends object>(names: T, value: unknown, kind: string, rule?: Rule) {
  if (typeof value !== "string" || !Object.hasOwn(names, value)) {
    const prefix = rule ? ruleLabel(rule.id, rule.name) + " — " : "";
    throw Error(prefix + "Unknown " + kind + ": " + String(value));
  }
  return names[value as keyof T];
}

export function namedId<T extends Record<string, string>>(
  names: T, value: keyof T | { id: string }, kind: string, rule: Rule,
) {
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") return value.id;
  return lookup(names, value, kind, rule);
}

export function identifier(value: string) {
  if (typeof value !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value)) throw Error("Invalid identifier: " + value);
  return value;
}
export function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw Error("Expected integer");
  return String(value);
}
