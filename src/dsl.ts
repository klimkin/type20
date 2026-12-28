import { type NonEmpty, checkShape } from "./compiler/identity";
import type { Effects } from "./compiler/effects";
import type { Numeric, Target, Test } from "./compiler/expressions";
import type { NativeQuery } from "./compiler/sampling";
export type Check = Readonly<{
  key: string; label: string; picks: readonly string[];
  apply?: (modifier: Modifier,stacks: Numeric) => Effects;
}>;
export function effectTarget(key: string,label: string,apply: NonNullable<Check["apply"]>): Check {
  return { key,label,picks: [],apply };
}
export type Modifier = Readonly<{
  key: string;
  label: string;
  field: string;
  operation: "maximum" | "add";
  delta: number;
}>;
export type Outcome = Modifier | Readonly<{
  operation: "program"; key: string; label: string; run: (stacks: Numeric) => Effects;
}>;
export type Effect = Outcome & { readonly lifetime: "consumable" | "persistent" };

export function programEffect(key: string,label: string,run: (stacks: Numeric) => Effects) {
  const target: Check = { key,label,picks: [] };
  const row = (lifetime: Effect["lifetime"]): Row => ({
    target,effect: { operation: "program",key,label,run,lifetime },
  });
  return { consumable: () => row("consumable"),persistent: () => row("persistent") };
}

export function checkModifier(base: Modifier) {
  checkShape(base, { key: "string", label: "string", field: "string", operation: "string", delta: "value" }, "Modifier");
}

export function modifier(base: Modifier) {
  checkModifier(base);
  return {
    consumable: (): Modifier & { lifetime: "consumable" } => ({ ...base, lifetime: "consumable" }),
    persistent: (): Modifier & { lifetime: "persistent" } => ({ ...base, lifetime: "persistent" }),
  };
}

// Guards are symbolic. The character supplies the tags and optional input at runtime.
export type Guard = Readonly<{ tags: readonly string[]; input?: string }>;
type Branch = Guard & { readonly effect: Effect };
type SelectionHints = Readonly<{ missing: string; choice: string }>;
export type Selector = Readonly<{ branches: readonly Branch[]; prompt: string; hints?: SelectionHints }>;
export function select<const T extends readonly Branch[]>(branches: NonEmpty<T>, prompt = "Check selection", hints?: SelectionHints): Selector {
  return hints === undefined ? { branches, prompt } : { branches, prompt, hints };
}

export type Row = Readonly<{ target: Check; effect: Effect | Selector }>;
type NativeDistribution = NativeQuery & {
  predicates: readonly ((target: Target) => Test)[];
  observe?: (target: Target,index: Numeric) => Effects;
};
export type Batch = Readonly<{ native?: NativeDistribution; mode: "sample" | "fixed"; replacement?: boolean; pool: readonly Row[]; count: number }>;

export function drawNative(options: Omit<NativeDistribution,"predicates"> & { count: number; replacement: boolean }) {
  checkShape(options, { source: "value", from: "string", filter: "value?", observe: "function?", count: "value",
    replacement: "boolean" }, "Native draw");
  return {
    classify(branches: readonly { when: NativeDistribution["predicates"][number]; row: Row }[],otherwise: Row): Batch {
      for (const branch of branches) checkShape(branch, { when: "function", row: "value" }, "Native draw branch");
      const { count,replacement,...query } = options;
      return {
        mode: "sample",count,replacement,pool: [...branches.map(b => b.row),otherwise],
        native: { ...query,predicates: branches.map(b => b.when) },
      };
    },
  };
}

export function draw<const T extends readonly unknown[]>(items: NonEmpty<T>,count: number,options: { replacement: boolean }) {
  checkShape(options, { replacement: "boolean" }, "Draw");
  const { replacement } = options;
  return {
    map: (fn: (item: T[number]) => Row): Batch => ({ mode: "sample", replacement, pool: items.map(fn), count }),
  };
}

type Source<School extends string> = Readonly<{
  name: string;
  reference?: Readonly<{ name?: string; level: number; school: School }>;
  help?: string;
}>;
export type ActivationPolicy = Readonly<{
  cost?: number;
  spendOn?: "activate" | "deactivate";
  concurrency?: "exclusive" | "independent";
  disabled?: "pause" | "release";
  canActivate?: (slot: Numeric,remaining: Numeric) => readonly Test[];
}>;

export type Tracking = Readonly<{
  editor?: "counters" | import("./patterns/pool-form").TrackerEditor;
  targetOrder?: readonly Check[];
  policy?: ActivationPolicy;
  storage?: import("./patterns/tracker-store").TrackerStorage;
  title?: string; instructions?: string; activation?: string;
  onActivate?: (slot: Numeric) => Effects;
  onSpend?: (slot: Numeric) => Effects;
  onReset?: Effects;
}>;
export const poolLayout = Symbol("effectPools");
export function effectPools(prefix: string,options: Tracking & { reroll?: boolean } = {}) {
  const { reroll = false,...tracking } = options;
  return { kind: "pools",[poolLayout]: true,prefix,reroll,tracking } as const;
}
type Layout =
  | Readonly<{ kind?: "rows"; childPrefix: string; tagPrefix: string; labelPrefix: string }>
  | ReturnType<typeof effectPools>;

export type TrackerOptions<School extends string> = Readonly<{
  id: string;
  source: Source<School>;
  layout?: Layout;
  placement?: "spell" | "conferred";
  onAdd: Batch | readonly Row[];
  endWhen: "allConsumed" | "manual";
}>;

export type RowDefinition = Omit<TrackerOptions<string>, "onAdd"> & { kind: "rows"; batch: Batch };
