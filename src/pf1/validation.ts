import { ruleLabel } from "../compiler/identity";

export function requireKind<T extends string | { recordType: string }>(ref: T, expected: string): T {
  if (typeof ref !== "string" && ref.recordType !== expected)
    throw Error("Expected a " + expected + " reference, received " + ref.recordType);
  return ref;
}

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

// Weapon initialization can run at First/495. Equipment status and
// companion advancement are not known early enough for a bootstrap.
export function checkLateGrant(ref: import("../compiler/records").Link, condition: string) {
  if (typeof ref !== "string" && ref.recordType === "weapon")
    throw Error("Cannot grant " + ref.id + " because weapons initialize before " + condition + " is known");
}

export function identifier(value: string) {
  if (typeof value !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value)) throw Error("Invalid identifier: " + value);
  return value;
}
export function integer(value: number) {
  if (!Number.isSafeInteger(value)) throw Error("Expected integer");
  return String(value);
}
