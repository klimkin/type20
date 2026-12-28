import { isDeepStrictEqual } from "node:util";
import { describeInput, integerInRange, checkShape, requireValid, id, literal, validateIdentity } from "../compiler/identity";
import { checkModifier, poolLayout } from "../dsl";
import type { Check, Effect, Guard, Outcome, Row, RowDefinition, Selector } from "../dsl";

// One state byte and a target/modifier pair per slot.
const stateBudget = 30;

function register<T extends { key: string }>(table: Map<string, T>, item: T) {
  const previous = table.get(item.key);
  if (!previous) table.set(item.key, item);
  else requireValid(isDeepStrictEqual(previous, item), `Conflicting key: ${item.key}`);
}

function validateLayout(layout: NonNullable<RowDefinition["layout"]>) {
  if (layout?.kind !== "pools") {
    checkShape(layout, { kind: "string?", childPrefix: "string", tagPrefix: "string", labelPrefix: "string" }, "Row layout and Hero Lab ID prefixes");
    requireValid(layout.kind === undefined || layout.kind === "rows", "Invalid row layout kind: " + describeInput(layout.kind));
    return;
  }
  requireValid(layout[poolLayout] === true, "Use effectPools(prefix, options) for a pool layout");
  checkShape<Omit<typeof layout, typeof poolLayout>>(layout, {
    kind: "string", prefix: "string", reroll: "boolean", tracking: "value",
  }, "Pool layout");
  const { tracking } = layout;
  requireValid(layout.reroll || tracking.onReset === undefined, "onReset requires reroll");
  checkShape(tracking, { editor: "value?", targetOrder: "array?", policy: "value?", storage: "value?", title: "string?", instructions: "string?",
    activation: "string?", onActivate: "function?", onSpend: "function?", onReset: "array?" }, "Tracker");
  if (tracking.editor !== undefined && tracking.editor !== "counters" && typeof tracking.editor !== "function")
    throw Error("Unknown tracker editor: " + describeInput(tracking.editor));
  if (tracking.policy !== undefined)
    checkShape(tracking.policy, { cost: "value?", spendOn: "string?", concurrency: "string?", disabled: "string?",
      canActivate: "function?" }, "Activation policy");
  if (tracking.storage !== undefined)
    checkShape(tracking.storage, { version: "string", field: "value?", capacity: "value?", codec: "value?" }, "Tracker storage");
}

function validate({ id: parent, source, batch, layout, endWhen }: RowDefinition) {
  checkShape(source, { name: "string", reference: "value?", help: "string?" }, "Spell source");
  if (source.reference !== undefined) checkShape(source.reference, { name: "string?", level: "value", school: "string" }, "Spell reference");
  if (layout !== undefined) validateLayout(layout);
  checkShape(batch, { native: "value?", mode: "string", replacement: "boolean?", pool: "array", count: "value" }, "Draw");
  const { count, pool, mode } = batch;
  for (const row of pool) checkShape(row, { target: "value", effect: "value" }, "Effect row");
  const prefix = layout?.kind === "pools" ? layout.prefix : undefined;
  const prefixes = layout && layout.kind !== "pools" ? layout :
    { childPrefix: prefix ?? parent, tagPrefix: prefix ?? parent, labelPrefix: "#" };
  literal(prefixes.labelPrefix);
  if (source.help) literal(source.help);
  if (source.reference) {
    if (source.reference.name !== undefined) literal(source.reference.name);
    id(source.reference.school);
    requireValid(
      integerInRange(source.reference.level, 0),
      "Invalid reference level: " + describeInput(source.reference.level),
    );
  }
  requireValid(integerInRange(count, 1) && pool.length > 0 && (batch.native !== undefined || batch.replacement || count <= pool.length), "Invalid row count: " + describeInput(count) + ", pool: " + describeInput(pool));
  requireValid(prefix !== undefined || count * 3 <= stateBudget, "Serialized rows exceed backend budget for row count: " + describeInput(count));
  requireValid(mode === "fixed" || mode === "sample", "Invalid batch mode: " + describeInput(mode));
  if (mode === "fixed") requireValid(count === pool.length, "Invalid fixed row count: " + describeInput(count));
  requireValid(endWhen === "manual" || endWhen === "allConsumed", "Invalid end condition: " + describeInput(endWhen));
  if (prefix !== undefined) requireValid(count <= (layout?.kind === "pools" ? layout.tracking?.storage?.codec?.max ?? 35 : 35),"Pool exceeds counter capacity for row count: " + describeInput(count));
  const slots = Array.from({ length: count }, (_, i) => i + 1);
  if (prefix !== undefined) {
    id(prefix);
    return { layout: prefixes, slots, prefix };
  }
  for (const i of slots) {
    id(prefixes.tagPrefix + i);
    id(prefixes.childPrefix + i);
    requireValid(prefixes.childPrefix + i !== parent, "Child ID duplicates parent");
  }
  return { layout: prefixes, slots, prefix };
}

function guardsOf(selector: Selector) {
  checkShape(selector, { branches: "array", prompt: "string", hints: "value?" }, "Selector");
  if (selector.hints !== undefined) checkShape(selector.hints, { missing: "string", choice: "string" }, "Selector hints");
  const { branches } = selector;
  for (const branch of branches) checkShape(branch, { tags: "array", input: "string?", effect: "value" }, "Selector branch");
  return branches.map(({ tags, input = "DRAW" }) => ({ tags: [...tags].sort(), input }));
}

function selection(pool: readonly Row[]) {
  const selectors = pool.flatMap(({ effect }) => ("branches" in effect ? [effect] : []));
  const [first, ...rest] = selectors;
  if (!first) return { guards: [{ tags: [], input: "DRAW" }], prompt: "Check Duration", hints: undefined };
  const guards = guardsOf(first);
  literal(first.prompt);
  if (first.hints) {
    literal(first.hints.missing);
    literal(first.hints.choice);
  }
  requireValid(guards.length > 0, "Empty selector branches: []");
  for (const other of rest) {
    requireValid(
      isDeepStrictEqual(guards, guardsOf(other)) && first.prompt === other.prompt && isDeepStrictEqual(first.hints, other.hints),
      "Inconsistent selector guards",
    );
  }
  return { guards, prompt: first.prompt, hints: first.hints };
}

function validateGuard({ tags, input = "DRAW" }: Guard, rowCount?: number) {
  for (const tag of tags) {
    const parts = tag.split(".");
    requireValid(parts.length === 2, "Invalid tag: " + describeInput(tag));
    parts.forEach(id);
  }
  literal(input);
  requireValid(
    input === input.toUpperCase() && (rowCount === undefined || input.length !== 3 * rowCount),
    "Input collides with state or is not uppercase: " + describeInput(input),
  );
}

function calculation({ lifetime, ...mod }: Effect): Outcome {
  checkShape({ key: mod.key, label: mod.label }, { key: "string", label: "string" }, "Effect modifier");
  literal(mod.label);
  requireValid(lifetime === "persistent" || lifetime === "consumable", "Invalid lifetime: " + describeInput(lifetime));
  if (mod.operation === "program") {
    checkShape(mod, { key: "string", label: "string", operation: "string", run: "function" }, "Program effect");
    return mod;
  }
  checkModifier(mod);
  const { field,operation,delta } = mod;
  id(field);
  requireValid(operation === "maximum" || operation === "add", "Invalid operation: " + describeInput(operation));
  requireValid(
    Number.isSafeInteger(delta) && delta !== 0 && (operation === "add" || delta > 0),
    "Invalid delta: " + describeInput(delta),
  );
  return mod;
}

// Existing one-character IDs are part of the saved row format.
function tokens(keys: string[],alphabet: string) {
  const unique = [...new Set(keys)].sort();
  const free = Array.from(alphabet).filter(c => !unique.includes(c));
  const codes = new Map(unique.map(key => {
    if (typeof key !== "string" || !key.trim()) throw Error("Empty effect key: " + describeInput(key));
    const token = key.length === 1 && alphabet.includes(key) ? key : free.shift();
    if (!token) throw Error("Row encoding exhausted: " + keys.length + " keys");
    return [key,token] as const;
  }));
  return (key: string) => codes.get(key)!;
}

export function lower(definition: RowDefinition) {
  const { layout, slots, prefix } = validate(definition);
  validateIdentity(definition);
  const {
    id: parent,
    source,
    endWhen,
    batch: { pool, count, mode },
  } = definition;
  const { guards, prompt, hints } = selection(pool);
  const checks = new Map<string, Check>();
  const mods = new Map<string, Outcome>();
  const pairs = new Set<string>();
  const lifetimes = new Map<string, Effect["lifetime"]>();
  for (const { target } of pool) {
    checkShape({ key: target?.key, label: target?.label, picks: target?.picks, apply: target?.apply },
      { key: "string", label: "string", picks: "array", apply: "function?" }, "Effect target");
    literal(target.label);
    requireValid(
      new Set(target.picks).size === target.picks.length,
      "Expected distinct picks, received " + JSON.stringify(target.picks),
    );
    target.picks.forEach(id);
    register(checks, target);
  }

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-abcdefghijklmnopqrstuvwxyz";
  const targetCode = tokens([...checks.keys()],alphabet);
  const modifierCode = tokens(pool.flatMap(({ effect }) => "branches" in effect ?
    effect.branches.map(b => b.effect.key) : [effect.key]),alphabet);
  const pairKey = (target: string,modifier: string) => targetCode(target)+modifierCode(modifier);
  // A native classification may match many records. With replacement a
  // draw can repeat one row. Otherwise count available copies per case.
  let maxCharges = definition.batch.native || (mode === "sample" && definition.batch.replacement) ? count : 0;
  const cases = guards.map((guard, i) => {
    validateGuard(guard, prefix === undefined ? count : undefined);
    requireValid(
      !guards.slice(0, i).some((g) => isDeepStrictEqual(g, guard)),
      "Duplicate selector guard",
    );
    const charges = new Map<string, number>();
    let keys = "",
      flags = "";
    for (const { target, effect } of pool) {
      const selected = "branches" in effect ? effect.branches[i]!.effect : effect;
      requireValid(selected.operation === "program" || !!target.apply || target.picks.length > 0,"Expected distinct picks, received " + JSON.stringify(target.picks));
      register(mods, calculation(selected));
      const pair = pairKey(target.key,selected.key);
      if (prefix !== undefined) {
        requireValid(!lifetimes.has(pair) || lifetimes.get(pair) === selected.lifetime,
          "A pool needs one lifetime per target and modifier");
        lifetimes.set(pair, selected.lifetime);
        if (selected.lifetime === "consumable" && maxCharges < count) {
          const copies = (charges.get(pair) ?? 0) + 1;
          charges.set(pair, copies);
          maxCharges = Math.max(maxCharges, copies);
        }
      }
      pairs.add(pair);
      keys += pair;
      flags += selected.lifetime === "persistent" ? "P" : "N";
    }
    return { ...guard, keys, flags };
  });
  const tracking = definition.layout?.kind === "pools" ? definition.layout.tracking : undefined;
  if (tracking?.targetOrder !== undefined) {
    requireValid(tracking.editor === "counters", "targetOrder requires the counters editor");
    const remaining = new Map(checks);
    for (const target of tracking.targetOrder) {
      requireValid(remaining.delete(target?.key), "Unknown or repeated targetOrder target: " + describeInput(target?.label ?? target));
    }
    requireValid(!remaining.size, "Missing targetOrder targets: " + [...remaining.values()].map(target => target.label).join(", "));
  }
  if (!cases.some(c => c.flags.includes("N"))) {
    requireValid(endWhen !== "allConsumed", "Expiry needs a consumable effect");
    for (const key of ["onSpend", "onActivate", "activation", "policy"] as const)
      requireValid(tracking?.[key] === undefined, key + " needs a consumable effect");
  }
  return {
    id: parent,
    placement: definition.placement,
    source,
    layout,
    prefix,
    tracking,
    reroll: definition.layout?.kind === "pools" && !!definition.layout.reroll,
    slots,
    endWhen,
    n: count,
    mode,
    poolSize: pool.length,
    native: definition.batch.native,
    replacement: definition.batch.replacement ?? false,
    checks: [...checks.values()],
    mods: [...mods.values()],
    pairs,pairKey,targetCode,modifierCode,
    lifetimes,
    maxCharges,
    cases,
    hints,
    prompt,
  };
}
export type Plan = ReturnType<typeof lower>;
