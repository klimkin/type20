import { checkOptions, ruleLabel } from "./compiler/identity";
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
  checkOptions(base, ["key", "label", "field", "operation", "delta"] satisfies (keyof Modifier)[], "Modifier");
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
export function select(branches: readonly Branch[], prompt = "Check selection", hints?: SelectionHints): Selector {
  return hints ? { branches, prompt, hints } : { branches, prompt };
}

export type Row = Readonly<{ target: Check; effect: Effect | Selector }>;
type NativeDistribution = import("./program").NativeQuery & {
  predicates: readonly ((target: import("./program").Target) => import("./program").Test)[];
  observe?: (target: import("./program").Target,index: Numeric) => Effects;
};
type Batch = Readonly<{ native?: NativeDistribution; mode: "sample" | "fixed"; replacement?: boolean; pool: readonly Row[]; count: number }>;

function checkDraw(options: { replacement: boolean }) {
  if (typeof options?.replacement !== "boolean") throw Error("Specify replacement: true or false for a draw");
}

export function drawNative(options: Omit<NativeDistribution,"predicates"> & { count: number; replacement: boolean }) {
  checkDraw(options);
  checkOptions(options, ["source", "from", "filter", "observe", "count", "replacement"], "Native draw");
  return {
    classify(branches: readonly { when: NativeDistribution["predicates"][number]; row: Row }[],otherwise: Row): Batch {
      for (const branch of branches) checkOptions(branch, ["when", "row"], "Native draw branch");
      const { count,replacement,...query } = options;
      return {
        mode: "sample",count,replacement,pool: [...branches.map(b => b.row),otherwise],
        native: { ...query,predicates: branches.map(b => b.when) },
      };
    },
  };
}

export function draw<T>(items: readonly T[],count: number,options: { replacement: boolean }) {
  checkDraw(options);
  checkOptions(options, ["replacement"], "Draw");
  const { replacement } = options;
  return {
    map: (fn: (item: T) => Row): Batch => ({ mode: "sample", replacement, pool: items.map(fn), count }),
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
  editor?: import("./patterns/pool-form").TrackerEditor;
  policy?: ActivationPolicy;
  storage?: import("./patterns/tracker-store").TrackerStorage;
  title?: string; instructions?: string; activation?: string;
  onActivate?: (slot: Numeric) => Effects;
  onSpend?: (slot: Numeric) => Effects;
  onReset?: Effects;
}>;
export function effectPools(prefix: string,options: Tracking & { reroll?: boolean } = {}) {
  const { reroll = false,...tracking } = options;
  return { kind: "pools",view: "effects",prefix,reroll,tracking } as const;
}
type Layout =
  | Readonly<{ kind?: "rows"; childPrefix: string; tagPrefix: string; labelPrefix: string }>
  | Readonly<{ kind: "pools"; prefix: string; view?: "effects" | "grants"; reroll?: boolean; tracking?: Tracking }>;

type SpellAdjustment = Readonly<{
  id: string;
  source: Source;
  layout?: Layout;
  placement?: "spell" | "conferred";
  onAdd: Batch | readonly Row[];
  endWhen: "allConsumed" | "manual";
}>;

export function spellAdjustment(input: SpellAdjustment) {
  const { onAdd, ...spec } = input;
  checkOptions(input, ["id", "source", "layout", "onAdd", "endWhen", "placement"], ruleLabel(spec.id, spec.source.name));
  const batch: Batch = "pool" in onAdd ? onAdd : { mode: "fixed", pool: onAdd, count: onAdd.length };
  return { ...spec, kind: "rows" as const, batch };
}
export type RowDefinition = ReturnType<typeof spellAdjustment>;

export type Definition = RowDefinition | import("./adjustment").Adjustment;
