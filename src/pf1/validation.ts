import { ruleLabel } from "../compiler/identity";
import type { NativeRecord } from "../adjustment";
import type { RecordIdentity, RecordRef } from "../compiler/records";
import { components } from "./components";

// A component set identifies what this builder creates. Query components
// such as BaseWep instead describe which installed picks a rule can find.
const kinds = {
  Feat: "feat", Gear: "gear", Wondrous: "wondrousItem", Weapon: "weapon", ItemPower: "itemProperty",
  InPlay: "adjustment", Mechanics: "mechanics", Template: "template", Deity: "deity",
  Race: "race", Subtype: "subtype", AnimalComp: "animalCompanion", AnimTrick: "animalTrick",
  RaceSpec: "ability", Ability: "ability", CustomSpec: "classAbility", ClSpecial: "classAbility",
  Tracker: "resource",
} as const;
type Component = keyof typeof kinds;

// A class ability can be found through the general Ability query, but
// the narrower racial ability query cannot identify a class ability.
const abilities = components.abilities;
type NativeAbility = NativeRecord<typeof abilities.type, typeof abilities.component>;
export type Identity<K extends string = string> = RecordIdentity<
  RecordRef<K> | (K extends "classAbility" ? NativeAbility : never)
>;

const words = (kind: string) => kind.replace(/[A-Z]/g, c => " " + c.toLowerCase());

export function checkReplacement(component: string, identity: Identity) {
  const ref = identity.replaces;
  if (ref == null || typeof ref === "string" || !Object.hasOwn(kinds, component)) return;
  const kind = kinds[component as Component];
  if (ref.recordType === kind) return;
  if (kind === "classAbility" && ref.kind === "definition" &&
      ref.recordType === abilities.type && ref.component === abilities.component) return;
  const expected = words(kind);
  const actual = ref.kind === "definition" && ref.component === components.racialAbilities.component
    ? "racial ability" : typeof ref.recordType === "string" ? words(ref.recordType) : "an untyped reference";
  const label = ruleLabel(identity.id, identity.name);
  const article = /^[aeiou]/.test(expected) ? "an" : "a";
  throw Error(`${label} — Expected ${article} ${expected} replacement, received ${actual}`);
}

export function recordHeader<C extends Component>(component: C, identity: Identity<(typeof kinds)[NoInfer<C>]>) {
  checkReplacement(component, identity);
  return { component, identity };
}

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
