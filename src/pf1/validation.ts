import { integerInRange, checkObject, checkShape, describeInput, type OptionShape, ruleLabel } from "../compiler/identity";
import type { Component, NativeRecord } from "../adjustment";
import { checkIdentity, identityShape, isRecordRef, recordId, type CatalogRecord, type Link, type NamedRef, type RecordIdentity, type RecordRef } from "../compiler/records";
import { components } from "./components";

// A builder accepts its own kind and any listed broader queries. A
// specific installed record keeps its known kind even if found through
// a broad query. Never infer the kind from an ID prefix or display name.
function accepts<K extends string, Q extends Component[]>(kind: K, ...queries: Q) {
  return { kind, queries };
}

const classAbility = accepts("classAbility", components.abilities);
const replacements = {
  Feat: accepts("feat"),
  Metamagic: accepts("metamagic"),
  Gear: accepts("gear"),
  Wondrous: accepts("wondrousItem", components.gear),
  Weapon: accepts("weapon", components.gear),
  ItemPower: accepts("itemProperty"),
  InPlay: accepts("adjustment"),
  Mechanics: accepts("mechanics"),
  Template: accepts("template"),
  Deity: accepts("deity"),
  Race: accepts("race"),
  Subtype: accepts("subtype"),
  AnimalComp: accepts("animalCompanion", components.races),
  AnimTrick: accepts("animalTrick"),
  RaceSpec: accepts("ability"),
  Ability: accepts("ability"),
  CustomSpec: classAbility,
  ClSpecial: classAbility,
  Tracker: accepts("resource"),
};

type ComponentSet = keyof typeof replacements;
type ComponentsByKind = { [C in ComponentSet as (typeof replacements)[C]["kind"]]: C };
type RecordsByKind = { [K in keyof ComponentsByKind]: CatalogRecord<ComponentsByKind[K]> };
export type CatalogOf<K extends string> = RecordsByKind[K & keyof RecordsByKind];
// Refer to an authored record without guessing its kind from the ID.
export function catalogRef<C extends ComponentSet>(record: CatalogRecord<C>): NamedRef<(typeof replacements)[C]["kind"]> {
  checkObject(record, "Catalog record");
  const { component, identity } = record;
  checkIdentity(identity);
  if (!Object.hasOwn(replacements, component)) throw Error("Unknown catalog component: " + component);
  return { kind: "reference", recordType: replacements[component].kind, id: identity.id, name: identity.name };
}

export type Reference<K extends string = string> = RecordRef<K> | CatalogOf<K>;

export function reference(ref: Reference): RecordRef;
export function reference(ref: Link | CatalogOf<string>): Link;
export function reference(ref: Link | CatalogOf<string>) {
  if (ref && typeof ref === "object" && "identity" in ref) return catalogRef(ref);
  return ref;
}

type ReplacementRule = (typeof replacements)[ComponentSet];
type QueryRef<Q> = Q extends Component<infer K, infer C>
  ? NativeRecord<K, C> & { readonly exactKind?: never } : never;
type Queries<K extends string> = Extract<ReplacementRule, { kind: K }>["queries"][number];
export type Identity<K extends string = string> = RecordIdentity<RecordRef<K> | QueryRef<Queries<K>>>;
export type ComponentIdentity<C extends string> = Identity<C extends ComponentSet ? (typeof replacements)[C]["kind"] : string>;

const words = (kind: string) => kind.replace(/[A-Z]/g, c => " " + c.toLowerCase());

export function checkReplacement(component: string, identity: Identity) {
  const ref = identity.replaces;
  if (ref == null || typeof ref === "string" || !Object.hasOwn(replacements, component)) return;
  const { kind, queries } = replacements[component as ComponentSet];
  if (ref.recordType === kind) return;
  if (ref.kind === "definition" && !("exactKind" in ref) &&
      queries.some(q => q.type === ref.recordType && q.component === ref.component)) return;
  const expected = words(kind);
  const actual = ref.kind === "definition" && ref.component === components.racialAbilities.component
    ? "racial ability" : typeof ref.recordType === "string" ? words(ref.recordType) : "an untyped reference";
  const label = ruleLabel(identity.id, identity.name);
  const article = /^[aeiou]/.test(expected) ? "an" : "a";
  throw Error(`${label} — Expected ${article} ${expected} replacement, received ${actual}`);
}

// Adding a field to a record also requires declaring it to the runtime validator.
export function recordHeader<C extends ComponentSet, T extends ComponentIdentity<NoInfer<C>>>(
  component: C, identity: T, options: OptionShape<Omit<NoInfer<T>, keyof RecordIdentity>>,
) {
  checkIdentity(identity);
  if ("inputs" in identity && !Object.hasOwn(options, "inputs"))
    throw Error(ruleLabel(identity.id, identity.name) + " — Only feats and adjustments support inputs");
  checkShape(identity, { ...identityShape, ...options } as OptionShape<T>, ruleLabel(identity.id, identity.name));
  if ("casterLevel" in identity && identity.casterLevel !== undefined)
    quantity(identity.casterLevel, "caster level", identity);
  checkReplacement(component, identity);
  return { component, identity };
}

export function requireKind<T extends RecordRef | CatalogRecord>(ref: T, ...expected: string[]): T {
  if (ref && typeof ref === "object" && !("identity" in ref) && !isRecordRef(ref))
    throw Error("Expected a record reference, received " + describeInput(ref));
  return requireLinkKind(ref, ...expected);
}

// These consumers read fields on a definition. A raw ID is only valid
// for the separate APIs whose signature accepts a RecordRef.
export function requireNative<K extends string>(ref: NativeRecord<K>, kind: K) {
  if (ref?.kind !== "definition")
    throw Error("Expected a native " + words(kind) + " reference, received " + describeInput(ref));
  return requireKind(ref, kind);
}

export function requireLinkKind<T extends Link | CatalogRecord>(ref: T, ...expected: string[]): T {
  if (typeof ref === "string" && ref.trim()) return ref;
  const label = expected.map(words).join(" or ");
  if (!ref || typeof ref !== "object") throw Error("Missing " + label + " reference, received " + describeInput(ref));
  const kind = "identity" in ref ? replacements[ref.component as ComponentSet]?.kind : ref.recordType;
  const id = "identity" in ref ? ref.identity.id : ref.id;
  if (!kind || !expected.includes(kind) || !id)
    throw Error("Expected " + label + " reference, received " + (typeof kind === "string" ? words(kind) : "an untyped reference") +
      (id ? " (" + id + ")" : "") + ", value " + describeInput(ref));
  return ref;
}

export function referenceId(ref: RecordRef | CatalogRecord, ...expected: string[]) {
  return recordId(requireKind(ref, ...expected));
}

type Rule = { id: string; name: string };

// Programmatic builds can bypass type checking. Only declared keys are valid names.
export function lookup<T extends object>(names: T, value: unknown, kind: string, rule?: Rule) {
  if (typeof value !== "string" || !Object.hasOwn(names, value)) {
    const prefix = rule ? ruleLabel(rule.id, rule.name) + " — " : "";
    throw Error(prefix + "Unknown " + kind + ": " + String(value));
  }
  return names[value as keyof T];
}

export type NamedChoice<T extends Record<string, string>> = keyof T | { id: T[keyof T] };

export function namedId<T extends Record<string, string>>(
  names: T, value: NamedChoice<NoInfer<T>>, kind: string, rule: Rule, options?: { labeled: true },
) {
  if (value && typeof value === "object") {
    const label = ruleLabel(rule.id, rule.name);
    if (options?.labeled) checkShape<{ id: string; name?: string }>(value, { id: "string", name: "string?" }, label + " " + kind);
    else checkShape<{ id: string }>(value, { id: "string" }, label + " " + kind);
    if (!Object.values(names).includes(value.id))
      throw Error(label + " — Unknown " + kind + ": " + value.id);
    return value.id;
  }
  return lookup(names, value, kind, rule);
}

export function identifier(value: string) {
  if (typeof value !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value)) throw Error("Invalid identifier: " + value);
  return value;
}
export function quantity(value: unknown, name: string, rule?: Rule, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (!integerInRange(value, minimum, maximum)) {
    const prefix = rule ? ruleLabel(rule.id, rule.name) + " — " : "";
    const range = maximum === Number.MAX_SAFE_INTEGER ? "at least " + minimum : "from " + minimum + " to " + maximum;
    throw Error(prefix + "Expected " + name + " to be an integer " + range + ", received " + describeInput(value));
  }
  return value;
}

// Prices and weights can be fractional.
export function nonnegative(value: unknown, name: string, rule: Rule) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw Error(ruleLabel(rule.id, rule.name) + " — Expected a nonnegative " + name + ", received " + describeInput(value));
}

// Native field dictionaries bypass the options of the named item builders.
export function checkItemFields(fields: CatalogRecord["fields"], rule: Rule) {
  if (!fields) return;
  for (const [key, label] of [["gCost", "cost"], ["gWeight", "weight"], ["iPriceCash", "gold price"]] as const) {
    if (fields[key] !== undefined) nonnegative(fields[key], label + " (" + key + ")", rule);
  }
  if (fields.iCL !== undefined) quantity(fields.iCL, "caster level (iCL)", rule);
  if (fields.iPrice !== undefined) quantity(fields.iPrice, "price bonus (iPrice)", rule, 1);
}

export function signedInteger(value: number, name = "", rule?: Rule) {
  if (!Number.isSafeInteger(value)) {
    const prefix = rule ? ruleLabel(rule.id, rule.name) + " — " : "";
    throw Error(prefix + "Expected integer" + (name ? " for " + name : "") + ", received " + describeInput(value));
  }
  return value;
}
