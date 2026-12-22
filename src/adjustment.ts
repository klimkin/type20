// References describe runtime objects. Input identity binds an expression to its control.
export type Minion = Readonly<{
  id: string;
  race?: string | Readonly<{ input: DefinitionChoice; directSpeeds: readonly string[] }>;
}>;
export type Collection<K extends string = string> = Readonly<{
  type: K; component: string; menu?: string; filters?: readonly Filter<K>[]; minion?: Minion; polyForm?: PolyForm;
}>;
export type Choice<K extends string = string> = Readonly<{ kind: "choice"; from: Collection<K> }>;
export type Filter<K extends string = string> = Readonly<{ type: K; group: string; tag: string; exclude?: boolean }>;
type Member<K extends string = string> = Readonly<{ kind: "member"; from: Collection<K> }>;
export type PickRef<K extends string = string> = Choice<K> | Member<K> | Readonly<{ kind: "fixed"; type: K; id: string }>;
export function where<K extends string>(from: Collection<K>, ...filters: Filter<NoInfer<K>>[]): Collection<K> {
  return { ...from, filters: [...(from.filters ?? []), ...filters] };
}
export type Counter = Readonly<{ kind: "counter"; min: number; max: number; initial: number }>;
export type TextInput = Readonly<{ kind: "text"; initial: string }>;
export function text(initial = ""): TextInput { return { kind: "text", initial }; }
type DefinitionFilter = Readonly<{
  groups?: Readonly<Record<string, readonly string[]>>;
  exclude?: readonly Readonly<{ group: string; tag: string }>[];
}>;
export type DefinitionChoice = Readonly<{ kind: "definitionChoice"; component: string }> & DefinitionFilter;
export function chooseDefinition(component: string, filter: DefinitionFilter = {}): DefinitionChoice {
  return { kind: "definitionChoice", component, ...filter };
}
export const definitionCount = (query: DefinitionChoice): Label => ({ kind: "definitionCount", query });
export type Control = Choice | DefinitionChoice | Counter | TextInput;

// Definitions are read-only. Looking one up never adds a pick to the hero.
type Bootstrap = Readonly<{ kind: "bootstrap" }>;
export type DefinitionRef = DefinitionChoice | Readonly<{ kind: "definition"; id: string; component: string }>;
export type ThingRef = Bootstrap | DefinitionRef;
export const definition = (id: string, component: string): DefinitionRef => ({ kind: "definition", id, component });
export const definitionValue = (target: ThingRef, field: string): Amount => ({ kind: "definitionValue", target, field });
export const hasBootstrap = (target: ThingRef, id: string): Predicate => ({ kind: "hasBootstrap", target, id });
export const forEachBootstrap = (target: DefinitionRef, apply: (item: Bootstrap) => readonly Action[], component?: string): Action => {
  const item: Bootstrap = { kind: "bootstrap" };
  return { kind: "eachBootstrap", target, item, effects: apply(item), ...(component === undefined ? {} : { component }) };
};
export const idOf = (target: ThingRef): Label => ({ kind: "id", target });
export const definitionIs = (target: ThingRef, id: string): Predicate => ({ kind: "definitionIs", target, id });
export const tagIds = (target: PickRef | ThingRef, group: string): Label => ({ kind: "tagIds", target, group });
export const tagNames = (target: PickRef | ThingRef, group: string): Label => ({ kind: "tagNames", target, group });
export const tagMax = (target: PickRef | ThingRef, group: string): Amount => ({ kind: "tagMax", target, group });
export const appendDescription = (label: Label): Action => ({ kind: "appendDescription", label });

export function choose<K extends string>(from: Collection<K>): Choice<K> {
  return { kind: "choice", from };
}
export function counter({ min = -99, max = 99, initial = Math.min(max, Math.max(min, 0)) } = {}): Counter {
  return { kind: "counter", min, max, initial };
}

export type Step = "equipment" | "checks" | "difficulty" | "enhancement" | "critical" | "replaceType" | "extendType"
  | "beforeForm" | "reach" | "actorSummary"
  | "presentation" | "damageNote" | "situational" | "damage" | "form" | "selectForm" | "gear" | "weight";
export type Stat = Readonly<{ kind: "stat"; target: PickRef; field: string; step: Step }>;
type Binary = "plus" | "minus" | "times" | "minimum" | "maximum";
export type Amount = number | Counter | Stat | Readonly<{ kind: Binary; left: Amount; right: Amount }>
  | Readonly<{ kind: "tagMax"; target: PickRef | ThingRef; group: string }>
  | Readonly<{ kind: "definitionValue"; target: ThingRef; field: string }>
  | Readonly<{ kind: "heroField"; id: string }>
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
  kind: "mark" | "unmark"; target: PickRef; group: string; tag: string | Amount; step: Step;
}>;
export type Predicate =
  | Readonly<{ kind: "hasBootstrap" | "definitionIs"; target: ThingRef; id: string }>
  | Readonly<{ kind: "compare"; op: "equal" | "above" | "below"; left: Amount; right: Amount }>
  | Readonly<{ kind: "matches"; target: PickRef; filter: Filter }>
  | Readonly<{ kind: "exists"; id: string; minion?: Minion }>
  | Readonly<{ kind: "all" | "any"; terms: readonly Predicate[] }>;
const comparison = (op: "equal" | "above" | "below") => (left: Amount, right: Amount): Predicate =>
  ({ kind: "compare", op, left, right });
export const above = comparison("above");
export const below = comparison("below");
export const equal = comparison("equal");
export function matches<K extends string>(target: PickRef<K>, filter: Filter<NoInfer<K>>): Predicate {
  return { kind: "matches", target, filter };
}
export const all = (...terms: Predicate[]): Predicate => ({ kind: "all", terms });
export const any = (...terms: Predicate[]): Predicate => ({ kind: "any", terms });
export function when(test: Predicate, ...effects: Action[]): Action {
  return { kind: "when", test, effects };
}
// A view describes a loop member at build time. Only the underlying pick
// and the actions that use it reach the compiler.
type View<K extends string, T> = Readonly<{ from: Collection<K>; project: (item: Member<K>) => T }>;
export function view<K extends string, T>(from: Collection<K>, project: (item: Member<K>) => T): View<K, T> {
  return { from, project };
}

type Apply<T> = (item: T) => readonly Action[];
export function forEach<K extends string, T>(source: View<K, T>, apply: Apply<T>): Action;
export function forEach<K extends string>(source: Collection<K>, apply: Apply<Member<K>>): Action;
export function forEach<K extends string, T>(source: Collection<K> | View<K, T>, apply: Apply<Member<K> | T>): Action {
  const item: Member<K> = { kind: "member", from: "project" in source ? source.from : source };
  return { kind: "each", item, effects: apply("project" in source ? source.project(item) : item) };
}

export type Label = string | TextInput | Readonly<{ kind: "signed" | "numberText"; value: Amount }>
  | Readonly<{ kind: "id"; target: ThingRef }>
  | Readonly<{ kind: "definitionCount"; query: DefinitionChoice }>
  | Readonly<{ kind: "tagIds" | "tagNames"; target: PickRef | ThingRef; group: string }>
  | Readonly<{ kind: "name"; target: PickRef | ThingRef }>
  | Readonly<{ kind: "join"; parts: readonly Label[] }>
  | Readonly<{ kind: "sequence"; first: Amount; count: Amount; increment: number }>;
export const signed = (value: Amount): Label => ({ kind: "signed", value });
export const numberText = (value: Amount): Label => ({ kind: "numberText", value });
export const nameOf = (target: PickRef | ThingRef): Label => ({ kind: "name", target });
export const join = (...parts: Label[]): Label => ({ kind: "join", parts });
export const sequence = (first: Amount, count: Amount, increment: number): Label =>
  ({ kind: "sequence", first, count, increment });
export const title = (label: Label): Action => ({ kind: "title", label });
export const annotate = (target: PickRef, label: Label): Action => ({ kind: "annotate", target, label });

export type Action = NumericAction | PropertyAction
  | Readonly<{ kind: "appendDescription"; label: Label }>
  | Readonly<{ kind: "eachBootstrap"; target: DefinitionRef; item: Bootstrap; component?: string; effects: readonly Action[] }>
  | Readonly<{ kind: "title"; label: Label }>
  | Readonly<{ kind: "skillBonus"; id: string; amount: Amount }>
  | Readonly<{ kind: "heroValue" | "abilityValue"; id: string; amount: Amount; step: Step }>
  | Readonly<{ kind: "annotate" | "damageNote" | "situational"; target: PickRef; label: Label }>
  | Readonly<{ kind: "when"; test: Predicate; effects: readonly Action[] }>
  | Readonly<{ kind: "each"; item: Member; effects: readonly Action[] }>
  | Readonly<{ kind: "bonus"; target: PickRef; field: string; step: Step; amount: Amount }>;

export function set(stat: Stat, amount: Amount): Action { return { kind: "set", stat, amount }; }
export function multiply(stat: Stat, amount: Amount): Action { return { kind: "multiply", stat, amount }; }
export function floorAt(stat: Stat, amount: Amount): Action { return { kind: "floorAt", stat, amount }; }
export function capAt(stat: Stat, amount: Amount): Action { return { kind: "capAt", stat, amount }; }
export function add(stat: Stat, amount: Amount): Action {
  return { kind: "add", stat, amount };
}

type Ability = Readonly<{
  id: string;
  name: string;
  amount?: Counter;
  effects: readonly Action[];
}>;
type Resource = Readonly<{ id: string; name: string; daily: number }>;
export type Feature = Readonly<{
  kind: "grant"; id: string; properties?: Readonly<Record<string, string>>;
  special?: Readonly<{ name: string; description: string; label?: Label }>;
}>;
export type Grant =
  | Feature
  | (Ability & { readonly kind: "activation" })
  | (Resource & { readonly kind: "resource" });

export function grant(id: string): Feature { return { kind: "grant", id }; }
export function special(id: string, name: string, description: string, label?: Label): Feature {
  return { kind: "grant", id, special: { name, description, ...(label !== undefined ? { label } : {}) } };
}
export function activation(spec: Ability): Grant { return { ...spec, kind: "activation" }; }
export function resource(spec: Resource): Grant { return { ...spec, kind: "resource" }; }

export type Profile = Readonly<{
  id: string; name: string; help?: string;
  effects?: readonly Action[];
  grants?: readonly Feature[];
}>;

// A native polymorph delegates eligibility, ability limits and bonuses to Pathfinder.
export type PolyForm = Readonly<{
  source: string;
  procedures: readonly [string, string, string];
  duration: string;
}>;

type Spec = Readonly<{
  id: string;
  name: string;
  help?: string;
  placement?: "other" | "spell" | "conferred";
  category?: string;
  minion?: Minion;
  polyForm?: PolyForm;
  inputs?: readonly Control[];
  effects?: readonly Action[];
  grants?: readonly Grant[];
  profiles?: readonly Profile[];
  exclusive?: string;
}>;
export function adjustment({ name, effects = [], grants = [], ...spec }: Spec) {
  return { ...spec, effects, grants, kind: "adjustment" as const, source: { name } };
}
export type Adjustment = ReturnType<typeof adjustment>;
