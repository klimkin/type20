import { node, inspect, type Choice, type Host, type Action as ActionNode } from "../adjustment/nodes";
import { grantStages } from "./timing";
import { grantLink, type GrantTarget } from "./grants";
import { lookup } from "./validation";
import { integerInRange, checkShape, describeInput, ruleLabel, withRuleContext } from "../compiler/identity";
import { add, type Action, type Amount, type NativeRecord } from "../adjustment";
import type { Effects } from "../compiler/effects";
import { absent, fieldTest, numberField, present, self, type Numeric, type Selection, type Target } from "./expressions";
import { stopIf } from "../compiler/effects";
import { tag } from "../compiler/records";
import { resolve, type Slot } from "./resolution";
import { Analysis } from "./analysis";
import { Context } from "./adjustment-entries";
import { requirement, type Requirement } from "./traits";

// The checkbox label, or true to show the record's own name.
export type Toggle = string | true;
type Bound = { ref: Host; target: Target };
type Spread = { target?: Target; combine: (direct: Effects, passedOn: Effects) => Effects };
// Some native checks are not ready in every phase.
type Guards = Effects | ((phase: string) => Effects);
type Options = {
  guards: Guards;
  grantSource?: "record" | "progression";
  choices?: ReadonlyMap<Choice, Selection>;
  equipped?: boolean;
  nativeSkills?: readonly Action[];
  sourceLevel?: Numeric;
  host?: Bound;
  spread?: (action: ActionNode) => Spread | undefined;
};

const periods = { day: "Day", roundsPerDay: "DayRound" };
type ItemSpell = { kind: "itemSpell"; spell: NativeRecord<"spell">; info: NativeRecord<"spell"> };
function spellReference(ref: NativeRecord<"spell">) {
  if (ref?.kind !== "definition" || ref.recordType !== "spell" || !ref.id)
    throw Error("Expected a spell reference, received " + describeInput(ref?.recordType ?? ref));
  return ref;
}
export function itemSpell(spell: NativeRecord<"spell">, ...info: [] | [NativeRecord<"spell">]): ItemSpell {
  return { kind: "itemSpell", spell: spellReference(spell), info: info.length ? spellReference(info[0]) : spell };
}

export const effectShape = {
  requirements: "array?", toggle: "value?", effects: "array?", uses: "value?", grants: "array?",
} as const;
type EffectOptions<E> = {
  requirements?: readonly Requirement[];
  uses?: { count: Amount; per: keyof typeof periods };
} & ({ toggle: Toggle; effects: E } | { toggle?: never; effects?: E });
export type RecordOptions<D extends "record" | "equipment" | "progression" = "record", E = readonly Action[]> = EffectOptions<E> & {
  grants?: readonly GrantTarget<D>[];
};
export type EquipmentOptions = EffectOptions<readonly Action[]> & { grants?: readonly (GrantTarget<"equipment"> | ItemSpell)[] };

export function magicItemVisibility(spec: EquipmentOptions, custom = false) {
  const visible = spec.toggle !== undefined || spec.uses !== undefined;
  return [
    ...(visible ? [tag("Helper", "ShowSpec")] : []),
    ...(visible || custom ? [tag("Helper", "EquipAvail")] : []),
  ];
}

export const worn = stopIf(absent(numberField("gIsEquip")));
export function equipmentEffects(spec: EquipmentOptions & { name: string; id: string }, nativeSkills: readonly Action[] = []) {
  return recordEffects(spec, { equipped: true, guards: [worn], nativeSkills });
}

// Numbers and trackers stay visible while an activation is switched off.
type EffectSpec = (RecordOptions | EquipmentOptions) & { name: string; id: string; value?: Amount };
export function recordEffects(spec: EffectSpec, options: Options) {
  return withRuleContext(ruleLabel(spec.id, spec.name), () => compileRecord(spec, options));
}

function compileRecord(spec: EffectSpec, options: Options) {
  const { id, uses, value, toggle, grants = [] } = spec;
  if (toggle !== undefined) {
    if (toggle !== true && typeof toggle !== "string")
      throw Error("Expected toggle to be true or a checkbox label. Omit toggle for passive effects. Received " + describeInput(toggle));
    if (typeof toggle === "string" && !toggle.trim()) throw Error("Empty toggle label, received " + describeInput(toggle));
    if (!spec.effects?.length) throw Error("Toggle without effects");
  }
  if (uses !== undefined) checkShape(uses, { count: "value", per: "string" }, "Daily uses");
  const period = uses && lookup(periods, uses.per, "usage period");
  const constant = typeof uses?.count === "number" ? uses.count : undefined;
  if (constant !== undefined && !integerInRange(constant, 1))
    throw Error("Expected a positive use count: " + spec.name + ", received " + constant);
  const own: Host = { kind: "host", type: "ability" };
  const raise = (field: string, amount: Amount) => add(node({ kind: "stat", target: own, field,
    displayName: field === "trkMax" ? "daily uses" : "ability value", step: "abilityValue" }), amount);
  const analysis = new Analysis(id, spec.name);
  if (options.equipped) analysis.details.push("Condition: equipped");
  if (spec.toggle !== undefined) analysis.details.push("Effects require activation");
  if (uses) analysis.details.push("Uses per " + uses.per + ": " + (constant ?? "calculated"));
  const values = analysis.collect(inspect([
    ...(value !== undefined ? [raise("abValue", value)] : []),
    ...(uses && constant === undefined ? [raise("trkMax", uses.count)] : []),
  ]), { entry: id, name: spec.name + " resource" });
  const effects = analysis.collect(inspect(spec.effects ?? []));
  if (options.nativeSkills?.length)
    analysis.collect(inspect(options.nativeSkills), { entry: id, name: "Equipped skill", native: true });
  // Custom weapons and armor keep a placeholder name until rendering.
  // Schedule all property description fragments together to preserve their order.
  const order = resolve(analysis, options.host ? "presentation" : "checks");
  const numbers = compileActions({ id, name: spec.name, effects: order(values) }, analysis, {
    // The resource belongs to the item, even while its benefits are inactive.
    guards: options.equipped || options.host ? [] : options.guards, ...(options.choices && { choices: options.choices }), host: { ref: own, target: self },
    ...(options.sourceLevel !== undefined && { sourceLevel: options.sourceLevel }),
  });
  const active = compileActions({ ...spec, effects: order(effects) }, analysis, options);
  analysis.finishBatches();
  const tags = [...active.tags];
  const destination = options.equipped || options.host ? "equipment" : options.grantSource ?? "record";
  const links = grants.map(target => {
    if (typeof target === "object" && target && "kind" in target && target.kind === "itemSpell") {
      if (!options.equipped || period !== periods.day || constant === undefined)
        throw Error("An item spell requires a fixed daily use count: " + spec.name);
      tags.push(tag("SpInfo", spellReference(target.info).id));
      return grantLink("spell", spellReference(target.spell), [tag("Helper", "ItemSpell"), tag("Usage", period)], { trkMax: constant });
    }
    const grant = grantLink(destination, target);
    if (!options.equipped) return grant;
    return { ...grant, condition: { stage: grantStages.conditional, test: fieldTest("gIsEquip", present) } };
  });
  if (period) {
    if (!tags.some(t => t.group === "SpInfo")) tags.push(tag("User", "Tracker"));
    tags.push(tag("Usage", period));
  }
  return {
    analysis, fields: { ...active.fields, ...(constant !== undefined && { trkMax: constant }) }, tags, grants: links,
    programs: [...numbers.programs, ...active.programs, ...(spec.requirements ?? []).map(requirement)],
  };
}

function compileActions(spec: { name: string; id: string; toggle?: Toggle; effects?: readonly ActionNode[] }, analysis: Analysis,
  { guards, choices, sourceLevel, host, spread }: Options) {
  const { toggle, effects = [] } = spec;
  const context = new Context([], spec.id, undefined, undefined, undefined, analysis);
  if (choices) {
    context.inputOwner = "feat";
    for (const [input, slot] of choices) context.bindings.set(input, { field: slot.id, owner: self });
  }
  if (sourceLevel !== undefined) context.sourceLevel = sourceLevel;
  const scripts = new Map<Slot, Effects[]>();
  function compile(action: ActionNode, target = host?.target) {
    context.scripts = new Map();
    if (host && target) context.host = { ref: host.ref, target };
    context.action(action);
    return context.scripts;
  }
  // A sequence orders its steps but does not make them one indivisible
  // script. Keep guards and loops intact while batching adjacent steps.
  function steps(action: ActionNode): ActionNode[] {
    return action.kind === "ordered" ? action.effects.flatMap(steps) : [action];
  }
  for (const action of effects.flatMap(steps)) {
    const route = spread?.(action);
    const direct = compile(action);
    const passedOn = route?.target && compile(action, route.target);
    for (const [step, blocks] of direct) {
      const block = route ? route.combine(blocks.flat(), passedOn?.get(step)!.flat() ?? []) : blocks.flat();
      scripts.set(step, [...scripts.get(step) ?? [], block]);
    }
  }
  const checks = (phase: string) => [
    ...(typeof guards === "function" ? guards(phase) : guards),
    ...(choices ? Array.from(choices.values(), slot => context.menuGuard(slot.id)) : []),
    ...(toggle !== undefined ? [stopIf(absent(numberField("abilActive")))] : []),
  ];
  return {
    fields: typeof toggle === "string" ? { actName: toggle } : {},
    tags: toggle !== undefined ? [tag("User", "Activation")] : [],
    programs: Array.from(scripts, ([step, blocks]) => analysis.batches.emit(...step, blocks, checks(step[0]))).flat(),
  };
}
