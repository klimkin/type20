import { add, type Action, type Amount, type Host, type NativeRecord, type Step } from "../adjustment";
import type { Effects } from "../compiler/effects";
import { absent, fieldTest, numberField, present, self, type Numeric, type Target } from "./expressions";
import { stopIf } from "../compiler/effects";
import { batches } from "../compiler/program";
import { link, tag, type Link } from "../compiler/records";
import { FieldOrder } from "./dependencies";
import { Analysis } from "./analysis";
import { Context } from "./adjustment-entries";
import { requirement, type Requirement } from "./traits";
import { timing } from "./timing";

// The checkbox label, or true to show the record's own name.
export type Toggle = string | true;
type Bound = { ref: Host; target: Target };
type Spread = { target: Target; combine: (direct: Effects, passedOn: Effects) => Effects };
// Some native checks are not ready in every phase.
type Guards = Effects | ((phase: string) => Effects);
type Options = { guards: Guards; equipped?: boolean; sourceLevel?: Numeric; host?: Bound; spread?: (action: Action) => Spread | undefined };

const periods = { day: "Day", roundsPerDay: "DayRound" };
type ItemSpell = { kind: "itemSpell"; spell: NativeRecord<"spell">; info: NativeRecord<"spell"> };
export function itemSpell(spell: NativeRecord<"spell">, info = spell): ItemSpell {
  return { kind: "itemSpell", spell, info };
}

export type RecordOptions = {
  requirements?: readonly Requirement[];
  toggle?: Toggle;
  effects?: readonly Action[];
  uses?: { count: Amount; per: keyof typeof periods };
  grants?: readonly Link[];
};
export type EquipmentOptions = Omit<RecordOptions, "grants"> & { grants?: readonly (Link | ItemSpell)[] };

export const worn = stopIf(absent(numberField("gIsEquip")));
export function equipmentEffects(spec: EquipmentOptions & { id: string }) {
  return recordEffects(spec, { equipped: true, guards: [worn] });
}

// Numbers and trackers stay visible while an activation is switched off.
export function recordEffects(spec: EquipmentOptions & { id: string; value?: Amount }, options: Options) {
  const { id, uses, value, grants = [] } = spec;
  const constant = typeof uses?.count === "number" ? uses.count : undefined;
  if (constant !== undefined && (!Number.isSafeInteger(constant) || constant < 1))
    throw Error("Expected a positive use count: " + id);
  const own: Host = { kind: "host", type: "ability" };
  const raise = (field: string, amount: Amount) => add({ kind: "stat", target: own, field, step: "abilityValue" }, amount);
  const analysis = new Analysis(id);
  if (options.equipped) analysis.details.push("Condition: equipped");
  if (spec.toggle !== undefined) analysis.details.push("Effects require activation");
  if (uses) analysis.details.push("Uses per " + uses.per + ": " + (constant ?? "calculated"));
  const values = analysis.collect([
    ...(value !== undefined ? [raise("abValue", value)] : []),
    ...(uses && constant === undefined ? [raise("trkMax", uses.count)] : []),
  ], { entry: id, name: id + " resource" });
  const effects = analysis.collect(spec.effects ?? []);
  const numbers = compileActions({ id, effects: values }, analysis, {
    guards: options.guards, host: { ref: own, target: self },
    ...(options.sourceLevel !== undefined && { sourceLevel: options.sourceLevel }),
  });
  const active = compileActions({ ...spec, effects }, analysis, options);
  const tags = [...active.tags];
  const links = grants.map(target => {
    if (typeof target !== "string" && target.kind === "itemSpell") {
      if (!options.equipped || uses?.per !== "day" || constant === undefined)
        throw Error("An item spell requires a fixed daily use count: " + id);
      tags.push(tag("SpInfo", target.info.id));
      return link(target.spell, [tag("Helper", "ItemSpell"), tag("Usage", periods[uses.per])], { trkMax: constant });
    }
    if (!options.equipped) return link(target, [tag("thing", "skipprereq")]);
    return { ...link(target), condition: { stage: { phase: "First", priority: 500 }, test: fieldTest("gIsEquip", present) } };
  });
  if (uses) {
    if (!tags.some(t => t.group === "SpInfo")) tags.push(tag("User", "Tracker"));
    tags.push(tag("Usage", periods[uses.per]));
  }
  return {
    analysis, fields: { ...active.fields, ...(constant !== undefined && { trkMax: constant }) }, tags, grants: links,
    programs: [...numbers.programs, ...active.programs, ...(spec.requirements ?? []).map(requirement)],
  };
}

function compileActions(spec: { id: string; toggle?: Toggle; effects?: readonly Action[] }, analysis: Analysis,
  { guards, sourceLevel, host, spread }: Options) {
  const { toggle, effects = [] } = spec;
  if (toggle !== undefined && !effects.length) throw Error("Toggle without effects: " + spec.id);
  if (toggle === "") throw Error("Empty toggle label: " + spec.id);
  const context = new Context([], spec.id, undefined, undefined, undefined, analysis);
  if (sourceLevel !== undefined) context.sourceLevel = sourceLevel;
  const scripts = new Map<Step, Effects[]>();
  function compile(action: Action, target = host?.target) {
    context.scripts = new Map();
    if (host && target) context.host = { ref: host.ref, target };
    context.action(action);
    return context.scripts;
  }
  for (const action of effects) {
    const other = spread?.(action);
    // Both paths run the same actions against different picks. Neither can
    // depend on writes from the other branch.
    const prior = context.order;
    if (other) {
      context.order = new FieldOrder();
      context.order.merge(prior);
    }
    const direct = compile(action);
    context.order = prior;
    const passedOn = other && compile(action, other.target);
    for (const [step, blocks] of direct) {
      const block = other ? other.combine(blocks.flat(), passedOn!.get(step)!.flat()) : blocks.flat();
      scripts.set(step, [...scripts.get(step) ?? [], block]);
    }
  }
  const checks = (phase: string) => [
    ...(typeof guards === "function" ? guards(phase) : guards),
    ...(toggle !== undefined ? [stopIf(absent(numberField("abilActive")))] : []),
  ];
  return {
    fields: typeof toggle === "string" ? { actName: toggle } : {},
    tags: toggle !== undefined ? [tag("User", "Activation")] : [],
    programs: Array.from(scripts, ([step, blocks]) => batches(...timing[step], blocks, checks(timing[step][0]))).flat(),
  };
}
