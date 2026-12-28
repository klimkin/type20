import { type NonEmpty, checkShape, ruleLabel } from "./compiler/identity";
import type { Effects, Numeric } from "./program";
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
type NativeDistribution = import("./program").NativeQuery & {
  predicates: readonly ((target: import("./program").Target) => import("./program").Test)[];
  observe?: (target: import("./program").Target,index: Numeric) => Effects;
};
type Batch = Readonly<{ native?: NativeDistribution; mode: "sample" | "fixed"; replacement?: boolean; pool: readonly Row[]; count: number }>;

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

export type Source = Readonly<{
  name: string;
  reference?: Readonly<{ name?: string; level: number; school: string }>;
  help?: string;
}>;
export type ActivationPolicy = Readonly<{
  cost?: number;
  spendOn?: "activate" | "deactivate";
  concurrency?: "exclusive" | "independent";
  disabled?: "pause" | "release";
  canActivate?: (slot: Numeric,remaining: Numeric) => readonly import("./program").Test[];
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

type SpellAdjustment = Readonly<{
  id: string;
  source: Source;
  layout?: Layout;
  placement?: "spell" | "conferred";
  onAdd: Batch | readonly Row[];
  endWhen: "allConsumed" | "manual";
}>;

export function spellAdjustment<const T extends SpellAdjustment["onAdd"]>(input: Omit<SpellAdjustment, "onAdd"> & {
  onAdd: T & (T extends readonly [] ? never : unknown);
}) {
  checkShape<SpellAdjustment>(input, { id: "string", source: "value", layout: "value?", onAdd: "value", endWhen: "string",
    placement: "string?" }, input?.id ? ruleLabel(input.id, input.source?.name) : "Spell adjustment");
  const { onAdd, ...spec }: SpellAdjustment = input;
  if (typeof onAdd !== "object" || (!Array.isArray(onAdd) && !("pool" in onAdd)))
    throw Error(ruleLabel(spec.id, spec.source?.name) + " — Expected a list or draw for onAdd");
  const batch: Batch = "pool" in onAdd ? onAdd : { mode: "fixed", pool: onAdd, count: onAdd.length };
  return { ...spec, kind: "rows" as const, batch };
}
export type RowDefinition = ReturnType<typeof spellAdjustment>;

export type Definition = RowDefinition | import("./adjustment").Adjustment;
