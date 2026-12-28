import { node, inspect, handle, checkHandle, type Node } from "./adjustment/nodes";
import type * as IR from "./adjustment/nodes";
import { checkCounter, type Counter as CounterData } from "./compiler/counter";
import { checkObject, checkShape, type OptionShape, type NonEmpty, ruleLabel, withRuleContext } from "./compiler/identity";
import { pickType, checkCollection, checkComponent, checkFilter, checkTarget, definitionGroups } from "./compiler/queries";
import type { Component, Filter, Collection, Minion, DefinitionFilter, DefinitionChoice as DefinitionData, NativeRecord, Gizmo, Feature } from "./compiler/references";
export type { Component, Filter, Collection, Minion, NativeRecord, Gizmo, Feature } from "./compiler/references";
export { component, record } from "./compiler/references";
import { checkSource } from "./pf1/components";
import { catalogRef, reference, type Reference } from "./pf1/validation";
import { asFeature, recordId, recordName } from "./compiler/records";
import type { GrantKind } from "./pf1/grants";

export type Choice<K extends string = string> = Node<IR.Choice<K>>;
export type DefinitionChoice<K extends string = string> = Node<DefinitionData<K>>;
type Member<K extends string = string> = Node<IR.Member<K>>;
export type PickRef<K extends string = string> = Node<IR.PickRef<K>>;
export type Host<K extends string = string> = Node<IR.Host<K>>;
function checkPicks(from: Collection) {
  checkCollection(from);
  checkSource(from.type, from.component, from.menu);
}

export function where<K extends string>(from: Collection<K>, ...filters: Filter<NoInfer<K>>[]): Collection<K> {
  checkPicks(from);
  for (const filter of filters) checkFilter(from.type, filter);
  return { ...from, filters: [...(from.filters ?? []), ...filters] };
}
export type Counter = Node<CounterData>;
type TextInput = Node<IR.TextInput>;
export function text(initial = ""): TextInput {
  if (typeof initial !== "string") throw Error("Expected a string for the initial text");
  return node({ kind: "text", initial });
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
  return handle({ kind: "definitionChoice", component, recordType: type, ...filter });
}
export function definitionCount(query: DefinitionChoice): Label {
  if (inspect(query)?.kind !== "definitionChoice") throw Error("Expected a definition query for definitionCount");
  checkHandle(query);
  return node({ kind: "definitionCount", query });
}
// Expressions must reference the same control object passed to inputs.
export type Control = Choice | DefinitionChoice | Counter | TextInput;

// Definitions are read-only. Looking one up never adds a pick to the hero.
type Bootstrap = Node<IR.Bootstrap>;
export type DefinitionRef<K extends string = string> = DefinitionChoice<K> | NativeRecord<K>;
export type ThingRef = Bootstrap | DefinitionRef;
export function pickOf<K extends string>(ref: NativeRecord<K>): PickRef<K> {
  checkTarget(ref, "pickOf");
  if (ref.kind !== "definition") throw Error("Expected a native record reference for pickOf");
  checkSource(ref.recordType, ref.component);
  return handle({ kind: "fixed", type: ref.recordType, id: ref.id, ...(ref.displayName && { displayName: ref.displayName }) });
}
function namedTarget(ref: Reference) {
  const id = recordId(ref), displayName = recordName(ref);
  return { id, ...(displayName && { displayName }) };
}

export function hasRecord(target: Exclude<Reference, string>): Predicate {
  const ref = reference(target);
  if (!ref || typeof ref === "string" || (ref.kind !== "definition" && ref.kind !== "reference"))
    throw Error("Expected a record for hasRecord");
  return node({ kind: "exists", ...namedTarget(ref) });
}

export function gizmo(entity: string, ...contents: NativeRecord[]): Gizmo {
  return { entity, contents };
}
export function inGizmo<K extends string>(owner: Gizmo, source: Collection<K>): Collection<K> {
  checkPicks(source);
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
  return node({ kind: "call", procedure, step });
}
export const definitionValue = (target: ThingRef, field: string): Amount => node({ kind: "definitionValue", target, field });
export const hasBootstrap = (target: ThingRef, ref: Reference): Predicate =>
  node({ kind: "hasBootstrap", target, ...namedTarget(ref) });
export const forEachBootstrap = <const E extends readonly Action[]>(target: DefinitionRef, apply: (item: Bootstrap) => NonEmpty<E>, source?: string | Component): Action => {
  checkTarget(target, "forEachBootstrap");
  if (inspect(target).kind !== "definition" && inspect(target).kind !== "definitionChoice") throw Error("Expected a definition reference for forEachBootstrap");
  if (typeof apply !== "function") throw Error("Expected a callback for forEachBootstrap");
  if (source !== undefined) checkComponent(source);
  const item: Bootstrap = handle({ kind: "bootstrap" });
  const component = typeof source === "string" ? source : source?.component;
  return node({ kind: "eachBootstrap", target, item, effects: apply(item), ...(component === undefined ? {} : { component }) });
};
export const idOf = (target: ThingRef): Label => node({ kind: "id", target });
export function definitionIs<K extends string>(target: DefinitionRef<K>, ref: Reference<NoInfer<K>>): Predicate;
export function definitionIs(target: ThingRef, id: string): Predicate;
export function definitionIs(target: ThingRef, input: Reference): Predicate {
  checkTarget(target, "definitionIs");
  const ref = reference(input);
  if (!ref) throw Error("Missing definition reference");
  const data = inspect(target);
  if (typeof ref !== "string" && "recordType" in data && data.recordType !== ref.recordType)
    throw Error("Expected a " + data.recordType + " reference");
  return node({ kind: "definitionIs", target, ...namedTarget(ref) });
}
export const tagIds = (target: PickRef | ThingRef, group: string): Label => node({ kind: "tagIds", target, group });
export const tagNames = (target: PickRef | ThingRef, group: string): Label => node({ kind: "tagNames", target, group });
export const tagMax = (target: PickRef | ThingRef, group: string): Amount => node({ kind: "tagMax", target, group });
export function appendDescription(label: Label, ref?: PickRef | Stat): Action {
  const target = inspect(ref);
  if (target && target.kind !== "stat") checkHandle(target);
  return node({ kind: "appendDescription", label, ...(target && { target: target.kind === "stat" ? target.target : target }) });
}

export function choose<K extends string>(from: Collection<K>): Choice<K> {
  checkPicks(from);
  return handle({ kind: "choice", from: Object.freeze({ ...from }) });
}
export function counter(options: { min?: number; max?: number; initial?: number } = {}): Counter {
  checkShape(options, { min: "value?", max: "value?", initial: "value?" }, "Counter");
  const { min = -99, max = 99, initial = Math.min(max, Math.max(min, 0)) } = options;
  return node(checkCounter({ kind: "counter", min, max, initial }));
}
export function counterForm(prefix: string, label: string, input: Counter) {
  return { prefix, label, input } as const;
}
export type SavedCounters = Readonly<{ prefix: string; labels: readonly string[] }>;
export function savedCounters<const T extends readonly string[]>(prefix: string, ...labels: NonEmpty<T>) {
  const editor = { prefix, labels };
  return {
    editor,
    count(this: void, label: T[number]): Amount {
      return node({ kind: "savedCount", editor, index: labels.indexOf(label) });
    },
  };
}

export type Step = "weaponAttack" | "equipment" | "checks" | "difficulty" | "enhancement" | "weaponQuality" | "replaceType" | "extendType"
  | "afterLevels" | "scoresReady" | "naturalArmor" | "afterAttributes" | "attributeBonus" | "conditionBonus"
  | "abilities" | "abilityValue" | "beforeForm" | "reach" | "actorSummary"
  | "presentation" | "damageNote" | "situational" | "damage" | "form" | "selectForm" | "gear" | "weight";
export type Stat = Node<IR.Stat>;
export type MutableStat = Node<IR.MutableStat>;
export type CheckTarget = Node<IR.CheckTarget>;
export type Amount = number | Node<Exclude<IR.Amount, number>>;
export function floorDivide(value: Amount, divisor: number): Amount { return node({ kind: "quotient", value, divisor }); }
const binary = (kind: IR.Binary) => (left: Amount, right: Amount): Amount => node({ kind, left, right });
export const plus = binary("plus");
export const minus = binary("minus");
export const times = binary("times");
export const minimum = binary("minimum");
export const maximum = binary("maximum");

export type Predicate = Node<IR.Predicate>;
const comparison = (op: "equal" | "above" | "below" | "atLeast") => (left: Amount, right: Amount): Predicate =>
  node({ kind: "compare", op, left, right });
export const above = comparison("above");
export const below = comparison("below");
export const equal = comparison("equal");
export const atLeast = comparison("atLeast");
export function matches<K extends string>(target: PickRef<K>, filter: Filter<NoInfer<K>>): Predicate {
  const type = pickType(inspect(target));
  checkHandle(target);
  checkFilter(type, filter);
  return node({ kind: "matches", target, filter });
}
export const all = <T extends Predicate[]>(...terms: NonEmpty<T>): Predicate => node({ kind: "all", terms });
export const any = <T extends Predicate[]>(...terms: NonEmpty<T>): Predicate => node({ kind: "any", terms });
export function when<T extends Action[]>(test: Predicate, ...effects: NonEmpty<T>): Action {
  return node({ kind: "when", test, effects });
}
export function sequenceOf<T extends Action[]>(...effects: NonEmpty<T>): Action {
  if (!effects.length) throw Error("Expected at least one sequence step");
  return node({ kind: "ordered", effects });
}
// The projection runs once at build time. Hero Lab iterates over the underlying picks.
type View<K extends string, T> = Readonly<{ from: Collection<K>; project: (item: Member<K>) => T }>;
export function view<K extends string, T>(from: Collection<K>, project: (item: Member<K>) => T): View<K, T> {
  return { from, project };
}

type Apply<T, E extends readonly Action[] = readonly Action[]> = (item: T) => NonEmpty<E>;
export function forEach<K extends string, T, const E extends readonly Action[]>(source: View<K, T>, apply: Apply<T, E>): Action;
export function forEach<K extends string, const E extends readonly Action[]>(source: Collection<K>, apply: Apply<Member<K>, E>): Action;
export function forEach<K extends string, T>(source: Collection<K> | View<K, T>, apply: Apply<Member<K> | T>): Action {
  checkTarget(source, "forEach");
  if (typeof apply !== "function") throw Error("Expected a callback for forEach");
  if ("project" in source && typeof source.project !== "function") throw Error("Expected a view projection for forEach");
  const from = "project" in source ? source.from : source;
  checkPicks(from);
  const item: Member<K> = handle({ kind: "member", from });
  return node({ kind: "each", item, effects: apply("project" in source ? source.project(item) : item) });
}

export type Label = string | Node<Exclude<IR.Label, string>>;
export const signed = (value: Amount): Label => node({ kind: "signed", value });
export const numberText = (value: Amount): Label => node({ kind: "numberText", value });
export const nameOf = (target: PickRef | ThingRef): Label => node({ kind: "name", target });
export const join = <T extends Label[]>(...parts: NonEmpty<T>): Label => node({ kind: "join", parts });
export const attackSeries = (first: Amount, count: Amount, increment: number): Label =>
  node({ kind: "attackSeries", first, count, increment });
export const title = (label: Label): Action => node({ kind: "title", label });
export function annotate(target: PickRef, label: Label): Action {
  if (target) checkHandle(target);
  return node({ kind: "annotate", target, label });
}

export type Addition = Node<IR.Addition>;
export type Against = Node<IR.Against>;
export type Action = Node<IR.Action>;

export function set(stat: MutableStat, amount: Amount): Action { return node({ kind: "set", stat, amount }); }
export function multiply(stat: MutableStat, amount: Amount): Action { return node({ kind: "multiply", stat, amount }); }
export function floorAt(stat: MutableStat, amount: Amount): Action { return node({ kind: "floorAt", stat, amount }); }
export function capAt(stat: MutableStat, amount: Amount): Action { return node({ kind: "capAt", stat, amount }); }
export function add(stat: Stat, amount: Amount): Addition {
  return node({ kind: "add", stat, amount });
}

export type Prerequisite = Readonly<{ message: string; test: Predicate }>;
export const prerequisite = (message: string, test: Predicate): Prerequisite => ({ message, test });
type Reusable = Readonly<{
  id: string;
  name: string;
  help?: string;
  requirements?: readonly Prerequisite[];
}>;
export type Ability<E extends readonly Action[] = readonly Action[]> = Reusable & Readonly<{ effects: NonEmpty<E> }>;
type Resource = Reusable & Readonly<{ daily: number }>;
type Special = Readonly<{
  kind: "grant"; id: string; recordType?: never; properties?: never;
  special: Readonly<{ name: string; description: string; label?: Label }>;
}>;
export type AdjustmentFeature = Feature<GrantKind<"adjustment">> | Special;
export type Grant = NormalizedGrant | Existing;
type NormalizedGrant =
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
export function ability<const E extends readonly Action[]>(spec: Ability<E>) {
  checkShape<Ability>(spec, { ...reusable, effects: "array" }, entryLabel(spec));
  return { ...spec, kind: "ability" } as const;
}
export function activation<const E extends readonly Action[]>(spec: Ability<E> & { amount?: Counter }) {
  checkShape<Ability & { amount?: Counter }>(spec, { ...reusable, effects: "array", amount: "value?" }, entryLabel(spec));
  if (spec.amount !== undefined) withRuleContext(entryLabel(spec), () => checkCounter(inspect(spec.amount!)));
  return { ...spec, kind: "activation" } as const;
}
export type Instance = Readonly<{ label: string; value: number }>;
type Activations<I extends readonly Instance[] = readonly Instance[], E extends readonly Action[] = readonly Action[]> = Reusable & {
  amount?: Counter; instances: NonEmpty<I>; effects: (value: Amount) => NonEmpty<E>;
};
export function activations<const I extends readonly Instance[], const E extends readonly Action[]>(spec: Activations<I, E>) {
  const label = entryLabel(spec);
  checkShape<Activations>(spec, { ...reusable, effects: "function", amount: "value?", instances: "array" }, label);
  if (spec.amount !== undefined) checkCounter(inspect(spec.amount));
  const effects = spec.effects(node({ kind: "parameter" }));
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
  grants?: readonly Grant[];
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
type ProfileOptions<P extends readonly Profile[]> =
  | { profiles: NonEmpty<P>; inputs?: readonly (Counter | TextInput)[] }
  | { profiles?: never; exclusive?: never };

export function adjustment<const T extends readonly Control[], const P extends readonly Profile[]>(
  input: Spec & EditorOptions & ProfileOptions<P> & { inputs?: T & InputLimits<T> },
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
  function normalize<T extends NormalizedGrant>(ref: T | Existing): T | Feature<GrantKind<"adjustment">> {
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
