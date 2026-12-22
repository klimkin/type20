// References describe runtime objects. Input identity binds an expression to its control.
export type Collection<K extends string = string> = Readonly<{
  type: K; component: string; menu: string;
}>;
export type Choice<K extends string = string> = Readonly<{ kind: "choice"; from: Collection<K> }>;
export type PickRef<K extends string = string> = Choice<K> | Readonly<{ kind: "fixed"; type: K; id: string }>;
export type Counter = Readonly<{ kind: "counter"; min: number; max: number; initial: number }>;
export type Control = Choice | Counter;

export function choose<K extends string>(from: Collection<K>): Choice<K> {
  return { kind: "choice", from };
}
export function counter({ min = -99, max = 99, initial = Math.min(max, Math.max(min, 0)) } = {}): Counter {
  return { kind: "counter", min, max, initial };
}

export type Step = "equipment" | "checks" | "difficulty";
export type Stat = Readonly<{ kind: "stat"; target: PickRef; field: string; step: Step }>;
type Binary = "plus" | "minus" | "times" | "minimum" | "maximum";
export type Amount = number | Counter | Stat | Readonly<{ kind: Binary; left: Amount; right: Amount }>;
const binary = (kind: Binary) => (left: Amount, right: Amount): Amount => ({ kind, left, right });
export const plus = binary("plus");
export const minus = binary("minus");
export const times = binary("times");
export const minimum = binary("minimum");
export const maximum = binary("maximum");

export type Action = Readonly<{ kind: "add"; stat: Stat; amount: Amount }>;
export function add(stat: Stat, amount: Amount): Action {
  return { kind: "add", stat, amount };
}

type Spec = Readonly<{
  id: string;
  name: string;
  help?: string;
  placement?: "other" | "spell" | "conferred";
  category?: string;
  inputs?: readonly Control[];
  effects: readonly Action[];
}>;
export function adjustment({ name, ...spec }: Spec) {
  return { ...spec, kind: "adjustment" as const, source: { name } };
}
export type Adjustment = ReturnType<typeof adjustment>;
