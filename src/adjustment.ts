import { checkCounter, type Counter } from "./compiler/counter";
import { checkObject, checkShape, type OptionShape, ruleLabel, withRuleContext } from "./compiler/identity";
import { pickType, checkCollection, checkComponent, checkFilter, checkTarget, definitionGroups } from "./compiler/queries";
import type { Component, Filter, Collection, Minion, DefinitionFilter, DefinitionChoice, NativeRecord, Gizmo, Feature } from "./compiler/references";
export type { Component, Filter, Collection, Minion, DefinitionChoice, NativeRecord, Gizmo, Feature } from "./compiler/references";
export { component, record } from "./compiler/references";
import { catalogRef, reference, type Reference } from "./pf1/validation";
import { asFeature, recordId, recordName } from "./compiler/records";
import type { GrantKind } from "./pf1/grants";

export type Choice<K extends string = string> = Readonly<{ kind: "choice"; from: Collection<K> }>;
type Member<K extends string = string> = Readonly<{ kind: "member"; from: Collection<K> }>;
export type PickRef<K extends string = string> = Choice<K> | Member<K> | Readonly<{ kind: "fixed"; type: K; id: string; displayName?: string }>
  | Host<K>;
// The item that carries a property. Each property record owns one.
export type Host<K extends string = string> = Readonly<{ kind: "host"; type: K }>;
export function where<K extends string>(from: Collection<K>, ...filters: Filter<NoInfer<K>>[]): Collection<K> {
  checkCollection(from);
  for (const filter of filters) checkFilter(from.type, filter);
  return { ...from, filters: [...(from.filters ?? []), ...filters] };
}
export type { Counter };
type TextInput = Readonly<{ kind: "text"; initial: string }>;
export function text(initial = ""): TextInput {
  if (typeof initial !== "string") throw Error("Expected a string for the initial text");
  return { kind: "text", initial };
}
export function chooseDefinition<K extends string>(source: Component<K>, filter?: DefinitionFilter): DefinitionChoice<K>;
export function chooseDefinition(source: string | Component, filter?: DefinitionFilter): DefinitionChoice;
export function chooseDefinition(source: string | Component, filter: DefinitionFilter = {}): DefinitionChoice {
  checkComponent(source);
  checkShape(filter, { groups: "dictionary?", exclude: "array?" }, "Definition filter");
  definitionGroups(filter);
  for (const entry of filter.exclude ?? []) checkShape(entry, { group: "string", tag: "string" }, "Definition exclusion");
  const { component, type } = typeof source === "string" ? { component: source, type: source } : source;
  if (!type) throw Error("Expected a query component");
  return { kind: "definitionChoice", component, recordType: type, ...filter };
}
export function definitionCount(query: DefinitionChoice): Label {
  if (query?.kind !== "definitionChoice") throw Error("Expected a definition query for definitionCount");
  return { kind: "definitionCount", query };
}
// Expressions must reference the same control object passed to inputs.
export type Control = Choice | DefinitionChoice | Counter | TextInput;

// Definitions are read-only. Looking one up never adds a pick to the hero.
type Bootstrap = Readonly<{ kind: "bootstrap" }>;
export type DefinitionRef<K extends string = string> = DefinitionChoice<K> | NativeRecord<K>;
export type ThingRef = Bootstrap | DefinitionRef;
export function pickOf<K extends string>(ref: NativeRecord<K>): PickRef<K> {
  checkTarget(ref, "pickOf");
  if (ref.kind !== "definition") throw Error("Expected a native record reference for pickOf");
  return { kind: "fixed", type: ref.recordType, id: ref.id, ...(ref.displayName && { displayName: ref.displayName }) };
}
function namedTarget(ref: Reference) {
  const id = recordId(ref), displayName = recordName(ref);
  return { id, ...(displayName && { displayName }) };
}

export function hasRecord(target: Exclude<Reference, string>): Predicate {
  const ref = reference(target);
  if (!ref || typeof ref === "string" || (ref.kind !== "definition" && ref.kind !== "reference"))
    throw Error("Expected a record for hasRecord");
  return { kind: "exists", ...namedTarget(ref) };
}

export function gizmo(entity: string, ...contents: NativeRecord[]): Gizmo {
  return { entity, contents };
}
export function inGizmo<K extends string>(owner: Gizmo, source: Collection<K>): Collection<K> {
  checkCollection(source);
  if (source.minion || source.gizmo) throw Error("Collection already has an owner");
  return { ...source, gizmo: owner };
}
export type Procedure = Readonly<{ kind: "procedure"; id: string }>;
export const procedure = (id: string): Procedure => ({ kind: "procedure", id });
function checkProcedure(entry: Procedure, context: string) {
  checkObject(entry, context);
  if (entry.kind !== "procedure") throw Error(context + " — Expected a procedure");
  checkShape(entry, { kind: "string", id: "string" }, context);
}
export function call(procedure: Procedure, step: Step): Action {
  checkProcedure(procedure, "Procedure call");
  return { kind: "call", procedure, step };
}
export const definitionValue = (target: ThingRef, field: string): Amount => ({ kind: "definitionValue", target, field });
export const hasBootstrap = (target: ThingRef, ref: Reference): Predicate =>
  ({ kind: "hasBootstrap", target, ...namedTarget(ref) });
export const forEachBootstrap = (target: DefinitionRef, apply: (item: Bootstrap) => readonly Action[], source?: string | Component): Action => {
  checkTarget(target, "forEachBootstrap");
  if (target.kind !== "definition" && target.kind !== "definitionChoice") throw Error("Expected a definition reference for forEachBootstrap");
  if (typeof apply !== "function") throw Error("Expected a callback for forEachBootstrap");
  if (source !== undefined) checkComponent(source);
  const item: Bootstrap = { kind: "bootstrap" };
  const component = typeof source === "string" ? source : source?.component;
  return { kind: "eachBootstrap", target, item, effects: apply(item), ...(component === undefined ? {} : { component }) };
};
export const idOf = (target: ThingRef): Label => ({ kind: "id", target });
export function definitionIs<K extends string>(target: DefinitionRef<K>, ref: Reference<NoInfer<K>>): Predicate;
export function definitionIs(target: ThingRef, id: string): Predicate;
export function definitionIs(target: ThingRef, input: Reference): Predicate {
  checkTarget(target, "definitionIs");
  const ref = reference(input);
  if (!ref) throw Error("Missing definition reference");
  if (typeof ref !== "string" && "recordType" in target && target.recordType !== ref.recordType)
    throw Error("Expected a " + target.recordType + " reference");
  return { kind: "definitionIs", target, ...namedTarget(ref) };
}
export const tagIds = (target: PickRef | ThingRef, group: string): Label => ({ kind: "tagIds", target, group });
export const tagNames = (target: PickRef | ThingRef, group: string): Label => ({ kind: "tagNames", target, group });
export const tagMax = (target: PickRef | ThingRef, group: string): Amount => ({ kind: "tagMax", target, group });
export const appendDescription = (label: Label, target?: PickRef | Stat): Action =>
  ({ kind: "appendDescription", label, ...(target && { target: target.kind === "stat" ? target.target : target }) });

export function choose<K extends string>(from: Collection<K>): Choice<K> {
  checkCollection(from);
  return { kind: "choice", from };
}
export function counter(options: { min?: number; max?: number; initial?: number } = {}): Counter {
  checkShape(options, { min: "value?", max: "value?", initial: "value?" }, "Counter");
  const { min = -99, max = 99, initial = Math.min(max, Math.max(min, 0)) } = options;
  return checkCounter({ kind: "counter", min, max, initial });
}
export function counterForm(prefix: string, label: string, input: Counter) {
  return { prefix, label, input } as const;
}
export type SavedCounters = Readonly<{ prefix: string; labels: readonly string[] }>;
export function savedCounters<const T extends readonly string[]>(prefix: string, ...labels: T) {
  const editor = { prefix, labels };
  return {
    editor,
    count(this: void, label: T[number]): Amount {
      return { kind: "savedCount", editor, index: labels.indexOf(label) };
    },
  };
}

export type Step = "weaponAttack" | "equipment" | "checks" | "difficulty" | "enhancement" | "weaponQuality" | "replaceType" | "extendType"
  | "afterLevels" | "scoresReady" | "naturalArmor" | "afterAttributes" | "attributeBonus" | "conditionBonus"
  | "abilities" | "abilityValue" | "beforeForm" | "reach" | "actorSummary"
  | "presentation" | "damageNote" | "situational" | "damage" | "form" | "selectForm" | "gear" | "weight";
export type Stat = Readonly<{ kind: "stat"; target: PickRef; field: string; step: Step; displayName?: string }>;
// We can add to every stat. Only a directly writable value can also be
// assigned, scaled or limited. Hero Lab computes a score from its bonuses.
export type MutableStat = Stat & { readonly step: Exclude<Step, "attributeBonus"> };
export type CheckTarget = Stat & { readonly check: true };
type Binary = "plus" | "minus" | "times" | "minimum" | "maximum";
export type Amount = number | Counter | (Stat & { readonly check?: never }) | Readonly<{ kind: Binary; left: Amount; right: Amount }>
  | Readonly<{ kind: "bonusOf" | "totalOf"; stat: CheckTarget }>
  | Readonly<{ kind: "classScaling"; base: number; everyLevels: number }>
  | Readonly<{ kind: "parameter" | "sourceLevel" }>
  | Readonly<{ kind: "savedCount"; editor: SavedCounters; index: number }>
  | Readonly<{ kind: "tagMax"; target: PickRef | ThingRef; group: string }>
  | Readonly<{ kind: "definitionValue"; target: ThingRef; field: string }>
  | Readonly<{ kind: "heroField"; id: string; displayName?: string }>
  | Readonly<{ kind: "macro"; name: string; id?: string; displayName?: string }>
  | Readonly<{ kind: "indexed"; stat: Stat; index: Amount }>
  | Readonly<{ kind: "quotient"; value: Amount; divisor: number }>;
export function floorDivide(value: Amount, divisor: number): Amount { return { kind: "quotient", value, divisor }; }
const binary = (kind: Binary) => (left: Amount, right: Amount): Amount => ({ kind, left, right });
export const plus = binary("plus");
export const minus = binary("minus");
export const times = binary("times");
export const minimum = binary("minimum");
export const maximum = binary("maximum");

type NumericAction = Readonly<{ kind: "add" | "set" | "multiply" | "floorAt" | "capAt"; stat: Stat; amount: Amount }>;
type PropertyAction = Readonly<{
  kind: "mark" | "unmark"; target: PickRef; group: string; tag: string; step: Step;
}>;
export type Predicate =
  | Readonly<{ kind: "hasBootstrap" | "definitionIs"; target: ThingRef; id: string; displayName?: string }>
  | Readonly<{ kind: "compare"; op: "equal" | "above" | "below" | "atLeast"; left: Amount; right: Amount }>
  | Readonly<{ kind: "matches"; target: PickRef; filter: Filter }>
  | Readonly<{ kind: "exists"; id: string; displayName?: string; minion?: Minion }>
  | Readonly<{ kind: "all" | "any"; terms: readonly Predicate[] }>;
const comparison = (op: "equal" | "above" | "below" | "atLeast") => (left: Amount, right: Amount): Predicate =>
  ({ kind: "compare", op, left, right });
export const above = comparison("above");
export const below = comparison("below");
export const equal = comparison("equal");
export const atLeast = comparison("atLeast");
export function matches<K extends string>(target: PickRef<K>, filter: Filter<NoInfer<K>>): Predicate {
  const type = pickType(target);
  checkFilter(type, filter);
  return { kind: "matches", target, filter };
}
// Statically empty calls are always an error. A mapped list can have an
// unknown length, so the compiler checks its contents at runtime.
type NonEmpty<T extends readonly unknown[]> = T extends readonly [] ? never : T;
export const all = <T extends Predicate[]>(...terms: NonEmpty<T>): Predicate => ({ kind: "all", terms });
export const any = <T extends Predicate[]>(...terms: NonEmpty<T>): Predicate => ({ kind: "any", terms });
export function when<T extends Action[]>(test: Predicate, ...effects: NonEmpty<T>): Action {
  return { kind: "when", test, effects };
}
export function sequenceOf<T extends Action[]>(...effects: NonEmpty<T>): Action {
  if (!effects.length) throw Error("Expected at least one sequence step");
  return { kind: "ordered", effects };
}
// The projection runs once at build time. Hero Lab iterates over the underlying picks.
type View<K extends string, T> = Readonly<{ from: Collection<K>; project: (item: Member<K>) => T }>;
export function view<K extends string, T>(from: Collection<K>, project: (item: Member<K>) => T): View<K, T> {
  return { from, project };
}

type Apply<T> = (item: T) => readonly Action[];
export function forEach<K extends string, T>(source: View<K, T>, apply: Apply<T>): Action;
export function forEach<K extends string>(source: Collection<K>, apply: Apply<Member<K>>): Action;
export function forEach<K extends string, T>(source: Collection<K> | View<K, T>, apply: Apply<Member<K> | T>): Action {
  checkTarget(source, "forEach");
  if (typeof apply !== "function") throw Error("Expected a callback for forEach");
  if ("project" in source && typeof source.project !== "function") throw Error("Expected a view projection for forEach");
  const item: Member<K> = { kind: "member", from: "project" in source ? source.from : source };
  checkCollection(item.from);
  return { kind: "each", item, effects: apply("project" in source ? source.project(item) : item) };
}

export type Label = string | TextInput | Readonly<{ kind: "signed" | "numberText"; value: Amount }>
  | Readonly<{ kind: "id"; target: ThingRef }>
  | Readonly<{ kind: "definitionCount"; query: DefinitionChoice }>
  | Readonly<{ kind: "tagIds" | "tagNames"; target: PickRef | ThingRef; group: string }>
  | Readonly<{ kind: "name"; target: PickRef | ThingRef }>
  | Readonly<{ kind: "join"; parts: readonly Label[] }>
  | Readonly<{ kind: "attackSeries"; first: Amount; count: Amount; increment: number }>;
export const signed = (value: Amount): Label => ({ kind: "signed", value });
export const numberText = (value: Amount): Label => ({ kind: "numberText", value });
export const nameOf = (target: PickRef | ThingRef): Label => ({ kind: "name", target });
export const join = <T extends Label[]>(...parts: NonEmpty<T>): Label => ({ kind: "join", parts });
export const attackSeries = (first: Amount, count: Amount, increment: number): Label =>
  ({ kind: "attackSeries", first, count, increment });
export const title = (label: Label): Action => ({ kind: "title", label });
export const annotate = (target: PickRef, label: Label): Action => ({ kind: "annotate", target, label });

type TypedAddition = Readonly<{
  kind: "bonus"; bonusType: string; penalty?: boolean; target: PickRef; step: Step; amount: Amount;
  // A typed contribution is stored separately from the field that limits can change.
  field: string; additiveField: string;
}>;
export type Addition = (NumericAction & { kind: "add" }) | TypedAddition;
export type Against = Readonly<{
  kind: "situational"; target: PickRef; label: Label; contribution: Addition; description: string; situation: string;
}>;

export type Action = NumericAction | PropertyAction
  | Readonly<{ kind: "ordered"; effects: readonly Action[] }>
  | Readonly<{ kind: "call"; procedure: Procedure; step: Step }>
  | Readonly<{ kind: "appendDescription"; label: Label; target?: PickRef }>
  | Readonly<{ kind: "proficiency"; weapons: Collection<"weapon"> }>
  | Readonly<{ kind: "eachBootstrap"; target: DefinitionRef; item: Bootstrap; component?: string; effects: readonly Action[] }>
  | Readonly<{ kind: "title"; label: Label }>
  | Readonly<{ kind: "heroValue" | "abilityValue"; id: string; displayName?: string; amount: Amount; step: Step }>
  | Readonly<{ kind: "annotate" | "damageNote" | "situational"; target: PickRef; label: Label }>
  | Readonly<{ kind: "when"; test: Predicate; effects: readonly Action[] }>
  | Readonly<{ kind: "each"; item: Member; effects: readonly Action[] }>
  | TypedAddition | Against;

export function set(stat: MutableStat, amount: Amount): Action { return { kind: "set", stat, amount }; }
export function multiply(stat: MutableStat, amount: Amount): Action { return { kind: "multiply", stat, amount }; }
export function floorAt(stat: MutableStat, amount: Amount): Action { return { kind: "floorAt", stat, amount }; }
export function capAt(stat: MutableStat, amount: Amount): Action { return { kind: "capAt", stat, amount }; }
export function add(stat: Stat, amount: Amount): NumericAction & { kind: "add" } {
  return { kind: "add", stat, amount };
}

export type Prerequisite = Readonly<{ message: string; test: Predicate }>;
export const prerequisite = (message: string, test: Predicate): Prerequisite => ({ message, test });
type Reusable = Readonly<{
  id: string;
  name: string;
  help?: string;
  requirements?: readonly Prerequisite[];
}>;
export type Ability = Reusable & Readonly<{ effects: readonly Action[] }>;
type Resource = Reusable & Readonly<{ daily: number }>;
type Special = Readonly<{
  kind: "grant"; id: string; recordType?: never; properties?: never;
  special: Readonly<{ name: string; description: string; label?: Label }>;
}>;
export type AdjustmentFeature = Feature<GrantKind<"adjustment">> | Special;
export type Grant =
  | AdjustmentFeature
  | (Ability & { readonly kind: "ability" })
  | (Ability & { readonly kind: "activation"; readonly amount?: Counter; readonly instances?: readonly Instance[] })
  | (Resource & { readonly kind: "resource" });

export function special(id: string, name: string, description: string, label?: Label): Special {
  return { kind: "grant", id, special: { name, description, ...(label !== undefined ? { label } : {}) } };
}
function entryLabel(entry: Pick<Reusable, "id" | "name">, context = "Record") {
  checkObject(entry, context);
  const { id, name } = entry;
  if (typeof id !== "string") throw Error("Expected a record ID");
  return ruleLabel(id, typeof name === "string" ? name : undefined);
}
const reusable = {
  id: "string", name: "string", help: "string?", requirements: "array?",
} satisfies OptionShape<Reusable>;
export function ability(spec: Ability) {
  checkShape(spec, { ...reusable, effects: "array" }, entryLabel(spec));
  return { ...spec, kind: "ability" } as const;
}
export function activation(spec: Ability & { amount?: Counter }) {
  checkShape(spec, { ...reusable, effects: "array", amount: "value?" }, entryLabel(spec));
  if (spec.amount !== undefined) withRuleContext(entryLabel(spec), () => checkCounter(spec.amount!));
  return { ...spec, kind: "activation" } as const;
}
export type Instance = Readonly<{ label: string; value: number }>;
export function activations(spec: Reusable & { amount?: Counter; instances: readonly Instance[]; effects: (value: Amount) => readonly Action[] }) {
  const label = entryLabel(spec);
  checkShape(spec, { ...reusable, effects: "function", amount: "value?", instances: "array" }, label);
  if (spec.amount !== undefined) checkCounter(spec.amount);
  const effects = spec.effects({ kind: "parameter" });
  if (!Array.isArray(effects)) throw Error(label + " — Expected an array from effects");
  return { ...spec, kind: "activation", effects } as const;
}
export function resource(spec: Resource) {
  checkShape(spec, { ...reusable, daily: "value" }, entryLabel(spec));
  return { ...spec, kind: "resource" } as const;
}

type Existing = Reference<GrantKind<"adjustment">>;
export type Profile = Readonly<{
  id: string; name: string; help?: string;
  effects?: readonly Action[];
  grants?: readonly (AdjustmentFeature | Existing)[];
}>;

// A native polymorph delegates eligibility, ability limits and bonuses to Pathfinder.
export type PolyForm = Readonly<{
  source: NativeRecord<"adjustment">;
  gizmo: Gizmo;
  procedures: Readonly<{ abilities: Procedure; modifiers: Procedure; eligibility: Procedure }>;
  duration: string;
}>;

type Spec = Readonly<{
  initiallyEnabled?: boolean;
  setup?: readonly import("./program").Program[];
  programs?: readonly import("./program").Program[];
  editor?: ReturnType<typeof counterForm> | SavedCounters | import("./program").Editor;
  id: string;
  name: string;
  help?: string;
  placement?: "other" | "spell" | "conferred";
  category?: import("./pf1/placement").AdjustmentCategory;
  minion?: Minion;
  polyForm?: PolyForm;
  gizmo?: Gizmo;
  requirements?: readonly Prerequisite[];
  inputs?: readonly Control[];
  effects?: readonly Action[];
  grants?: readonly (Grant | Existing)[];
  profiles?: readonly Profile[];
  exclusive?: string;
}>;
// Count literal controls by the saved slots they occupy. Computed lists
// of unknown length still go through the same checks when compiled.
type Menu = Choice | DefinitionChoice;
type Fits<T extends readonly Control[], Kind, Slots extends readonly number[]> =
  T extends readonly [infer Head, ...infer Tail extends Control[]]
    ? Head extends Kind
      ? Slots extends readonly [number, ...infer Left extends number[]] ? Fits<Tail, Kind, Left> : false
      : Fits<Tail, Kind, Slots>
    : true;
type InputLimits<T extends readonly Control[]> =
  false extends Fits<T, Menu, [1, 2]> | Fits<T, TextInput, [1, 2]> | Fits<T, Counter, [1]> ? never : unknown;
type EditorOptions =
  | { polyForm: PolyForm; editor?: never; gizmo?: never; minion?: never; profiles?: never; inputs?: readonly [] }
  | { polyForm?: never; gizmo?: never }
  | { polyForm?: never; editor?: never };
type ProfileOptions =
  | { profiles: readonly Profile[]; inputs?: readonly (Counter | TextInput)[] }
  | { profiles?: never; exclusive?: never };

export function adjustment<const T extends readonly Control[]>(
  input: Spec & EditorOptions & ProfileOptions & { inputs?: T & InputLimits<T> },
) {
  return buildAdjustment(input);
}

function buildAdjustment(input: Spec) {
  checkShape(input, {
    id: "string", name: "string", help: "string?", initiallyEnabled: "boolean?", setup: "array?", programs: "array?",
    editor: "value?", placement: "string?", category: "string?", minion: "value?", polyForm: "value?", gizmo: "value?",
    requirements: "array?", inputs: "array?", effects: "array?", grants: "array?", profiles: "array?", exclusive: "string?",
  }, entryLabel(input, "Adjustment"));
  const { name, effects = [], grants = [], profiles, ...spec } = input;
  if (spec.minion !== undefined) {
    checkShape(spec.minion, { id: "string", race: "value?" }, entryLabel(input) + " — Attached actor");
    const { race } = spec.minion;
    if (race !== undefined && typeof race !== "string")
      checkShape(race, { input: "value", directSpeeds: "array" }, entryLabel(input) + " — Actor race choices");
  }
  if (spec.polyForm !== undefined) {
    checkShape(spec.polyForm, { source: "value", gizmo: "value", procedures: "value", duration: "string" }, entryLabel(input) + " — Polymorph");
    checkShape(spec.polyForm.procedures, { abilities: "value", modifiers: "value", eligibility: "value" }, entryLabel(input) + " — Polymorph procedures");
    for (const [key, entry] of Object.entries(spec.polyForm.procedures))
      checkProcedure(entry, entryLabel(input) + " — Polymorph " + key);
  }
  for (const owner of [spec.gizmo, spec.polyForm?.gizmo])
    if (owner !== undefined) checkShape(owner, { entity: "string", contents: "array" }, entryLabel(input) + " — Gizmo");
  for (const profile of profiles ?? [])
    checkShape(profile, { id: "string", name: "string", help: "string?", effects: "array?", grants: "array?" },
      entryLabel(profile, entryLabel(input) + " profile"));
  function normalize<T extends Grant>(ref: T | Existing): T | Feature<GrantKind<"adjustment">> {
    if (ref && typeof ref === "object" && "identity" in ref) return asFeature(catalogRef(ref));
    if (typeof ref === "string" || ref?.kind === "definition" || ref?.kind === "reference") return asFeature(ref);
    return ref;
  }
  return { ...spec, effects, grants: grants.map(ref => normalize(ref)),
    ...(profiles && { profiles: profiles.map(({ grants, ...p }) => ({
      ...p, ...(grants && { grants: grants.map(ref => normalize(ref)) }),
    })) }),
    kind: "adjustment" as const, source: { name } };
}
export type Adjustment = ReturnType<typeof adjustment>;
