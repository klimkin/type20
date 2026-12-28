import type { Control as Input, Procedure, SavedCounters, Step } from "../adjustment";
import type { Collection, DefinitionChoice, Filter, Minion, NativeRecord, Node } from "../compiler/references";
import type { Counter } from "../compiler/counter";
import type { ValueMacro } from "../pf1/macros";

export type { Node };

export type TextInput = Readonly<{ kind: "text"; initial: string }>;
export type Control = Data<Input>;
export type Bootstrap = Readonly<{ kind: "bootstrap" }>;
export type Choice<K extends string = string> = Readonly<{ kind: "choice"; from: Collection<K> }>;
export type Member<K extends string = string> = Readonly<{ kind: "member"; from: Collection<K> }>;
export type Host<K extends string = string> = Readonly<{ kind: "host"; type: K }>;
export type PickRef<K extends string = string> = Choice<K> | Member<K> | Host<K>
  | Readonly<{ kind: "fixed"; type: K; id: string; displayName?: string }>;
type DefinitionRef = DefinitionChoice | NativeRecord;
export type ThingRef = Bootstrap | DefinitionRef;

// Bindings use object identity. An unchecked build must reject a copy
// even when its enumerable fields happen to describe a valid menu.
const handles = new WeakSet<object>();
export function handle<const T extends PickRef | DefinitionChoice | Bootstrap>(value: T): Node<T> {
  handles.add(value);
  return Object.freeze(value) as unknown as Node<T>;
}
export function checkHandle(value: object) {
  if (!handles.has(value)) throw Error("Expected a pick or menu from a builder such as pickOf, choose or chooseDefinition");
}

// A widened Stat may still be a check. It is safe to read as an amount
// only when its type rules out that case.
export type Stat = Readonly<{ kind: "stat"; target: PickRef; field: string; step: Step; displayName?: string; check?: true }>;
// We can add to every stat. Only a directly writable value can also be
// assigned, scaled or limited. Hero Lab computes a score from its bonuses.
export type MutableStat = Stat & { readonly step: Exclude<Step, "attributeBonus"> };
// Every check, including a chosen skill, exposes the additive bonus field.
export type CheckTarget = Stat & { readonly check: true; readonly field: "Bonus"; readonly step: "checks" };
export type Binary = "plus" | "minus" | "times" | "minimum" | "maximum";
type ReadableStat = Stat & { readonly check?: never };
export type Amount = number | Counter | ReadableStat | Readonly<{ kind: Binary; left: Amount; right: Amount }>
  | Readonly<{ kind: "bonusOf" | "totalOf"; stat: CheckTarget }>
  | Readonly<{ kind: "classScaling"; base: number; everyLevels: number }>
  | Readonly<{ kind: "parameter" | "sourceLevel" }>
  | Readonly<{ kind: "savedCount"; editor: SavedCounters; index: number }>
  | Readonly<{ kind: "tagMax"; target: PickRef | ThingRef; group: string }>
  | Readonly<{ kind: "definitionValue"; target: ThingRef; field: string }>
  | Readonly<{ kind: "heroField"; id: string; displayName?: string }>
  | Readonly<{ kind: "macro"; name: ValueMacro; id?: string; displayName?: string }>
  | Readonly<{ kind: "indexed"; stat: ReadableStat; index: Amount }>
  | Readonly<{ kind: "quotient"; value: Amount; divisor: number }>;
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
export type Label = string | TextInput | Readonly<{ kind: "signed" | "numberText"; value: Amount }>
  | Readonly<{ kind: "id"; target: ThingRef }>
  | Readonly<{ kind: "definitionCount"; query: DefinitionChoice }>
  | Readonly<{ kind: "tagIds" | "tagNames"; target: PickRef | ThingRef; group: string }>
  | Readonly<{ kind: "name"; target: PickRef | ThingRef }>
  | Readonly<{ kind: "join"; parts: readonly Label[] }>
  | Readonly<{ kind: "attackSeries"; first: Amount; count: Amount; increment: number }>;
type TypedAddition = Readonly<{
  kind: "bonus"; bonusType: string; penalty?: boolean; target: PickRef; step: Step; amount: Amount;
  // A typed contribution is stored separately from the field that limits can change.
  field: string; additiveField: string;
}>;
export type PlainAddition<S extends Stat = Stat, A extends Amount = Amount> =
  Readonly<{ kind: "add"; stat: S; amount: A }>;
export type Addition = PlainAddition | TypedAddition;
export type Against<A extends Addition = Addition> = Readonly<{
  kind: "situational"; target: PickRef; label: Label; contribution: A; description: string; situation: string;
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

// The two conversions are type-only. Internal data contains the same
// objects passed by the author, including lists of nested handles.
export type Data<T> = T extends Node<infer D> ? D : T extends readonly (infer E)[] ? readonly Data<E>[] : T;
type Fields<T> = { readonly [K in keyof T]: Data<T[K]> };

export function node<const T extends { kind: string }>(data: T): Node<Fields<T>> {
  return data as unknown as Node<Fields<T>>;
}

export function inspect<T>(value: T): Data<T> {
  return value as Data<T>;
}
