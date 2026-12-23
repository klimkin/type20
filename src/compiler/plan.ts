import { isDeepStrictEqual } from "node:util";
import type { Check, Definition, Effect, Guard, Modifier, Row, RowDefinition, Selector } from "../dsl";

// One state byte and a target/modifier pair per slot. Pool indices use printable ASCII.
const stateBudget = 30;

function requireValid(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function id(value: string) {
  requireValid(/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value), `Invalid Hero Lab ID: ${value}`);
}

export function literal(value: string) {
  requireValid(/^[ -~]+$/.test(value) && !/["\\]|\]\]>/.test(value), `Unsafe script literal: ${value}`);
  return value;
}

function register<T extends { key: string }>(table: Map<string, T>, item: T) {
  const previous = table.get(item.key);
  if (!previous) table.set(item.key, item);
  else requireValid(isDeepStrictEqual(previous, item), `Conflicting key: ${item.key}`);
}

export function validateIdentity(definition: Definition) {
  id(definition.id);
  literal(definition.source.name);
}

function validate({ id: parent, source, batch, layout, endWhen }: RowDefinition) {
  const { count, pool, mode } = batch;
  const prefix = layout?.kind === "pools" ? layout.prefix : undefined;
  const prefixes = layout && layout.kind !== "pools" ? layout :
    { childPrefix: prefix ?? parent, tagPrefix: prefix ?? parent, labelPrefix: "#" };
  literal(prefixes.labelPrefix);
  if (source.help) literal(source.help);
  if (source.reference) {
    if (source.reference.name !== undefined) literal(source.reference.name);
    id(source.reference.school);
    requireValid(
      Number.isSafeInteger(source.reference.level) && source.reference.level >= 0,
      "Invalid reference level",
    );
  }
  requireValid(Number.isInteger(count) && count >= 1 && pool.length > 0 && (batch.native !== undefined || batch.replacement || count <= pool.length), "Invalid row count");
  requireValid(prefix !== undefined || count * 3 <= stateBudget, "Serialized rows exceed backend budget");
  requireValid(mode === "fixed" || mode === "sample", "Invalid batch mode");
  requireValid(endWhen === "manual" || endWhen === "allConsumed", "Invalid end condition");
  if (prefix !== undefined) requireValid(count <= (layout?.kind === "pools" ? layout.tracking?.storage?.codec?.max ?? 35 : 35),"Pool exceeds counter capacity");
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

function guardsOf({ branches }: Selector) {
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
  requireValid(guards.length > 0, "Empty selector");
  for (const other of rest) {
    requireValid(
      isDeepStrictEqual(guards, guardsOf(other)) && first.prompt === other.prompt && isDeepStrictEqual(first.hints, other.hints),
      "Inconsistent selector guards",
    );
  }
  return { guards, prompt: first.prompt, hints: first.hints };
}

function validateGuard({ tags, input = "DRAW" }: Guard, count: number) {
  for (const tag of tags) {
    const parts = tag.split(".");
    requireValid(parts.length === 2, "Invalid tag");
    parts.forEach(id);
  }
  literal(input);
  requireValid(
    input === input.toUpperCase() && input.length !== 3 * count,
    "Input collides with state or is not uppercase",
  );
}

function calculation({ lifetime, ...mod }: Effect): Modifier {
  const { key, label, field, operation, delta } = mod;

  id(field);
  literal(label);
  requireValid(operation === "maximum" || operation === "add", "Invalid operation");
  requireValid(
    Number.isSafeInteger(delta) && delta !== 0 && (operation === "add" || delta > 0),
    "Invalid delta",
  );
  requireValid(lifetime === "persistent" || lifetime === "consumable", "Invalid lifetime");
  return mod;
}

// Existing one-character IDs are part of the saved row format.
function tokens(keys: string[],alphabet: string) {
  const unique = [...new Set(keys)].sort();
  const free = [...alphabet].filter(c => !unique.includes(c));
  const codes = new Map(unique.map(key => {
    if (!key.trim()) throw Error("Empty effect key");
    const token = key.length === 1 && alphabet.includes(key) ? key : free.shift();
    if (!token) throw Error("Row encoding exhausted");
    return [key,token] as const;
  }));
  return (key: string) => codes.get(key)!;
}

export function lower(definition: RowDefinition) {
  validateIdentity(definition);
  const { layout, slots, prefix } = validate(definition);
  const {
    id: parent,
    source,
    endWhen,
    batch: { pool, count, mode },
  } = definition;
  const { guards, prompt, hints } = selection(pool);
  const checks = new Map<string, Check>();
  const mods = new Map<string, Modifier>();
  const pairs = new Set<string>();
  const lifetimes = new Map<string, Effect["lifetime"]>();
  for (const { target } of pool) {

    literal(target.label);
    requireValid(
      (target.picks.length > 0 || !!target.apply) && new Set(target.picks).size === target.picks.length,
      "Expected distinct picks",
    );
    target.picks.forEach(id);
    register(checks, target);
  }

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-abcdefghijklmnopqrstuvwxyz";
  const targetCode = tokens([...checks.keys()],alphabet);
  const modifierCode = tokens(pool.flatMap(({ effect }) => "branches" in effect ?
    effect.branches.map(b => b.effect.key) : [effect.key]),alphabet);
  const pairKey = (target: string,modifier: string) => targetCode(target)+modifierCode(modifier);
  const cases = guards.map((guard, i) => {
    validateGuard(guard, count);
    requireValid(
      !guards.slice(0, i).some((g) => isDeepStrictEqual(g, guard)),
      "Duplicate selector guard",
    );
    let keys = "",
      flags = "";
    for (const { target, effect } of pool) {
      const selected = "branches" in effect ? effect.branches[i]!.effect : effect;
      register(mods, calculation(selected));
      const pair = pairKey(target.key,selected.key);
      if (prefix !== undefined) {
        requireValid(!lifetimes.has(pair) || lifetimes.get(pair) === selected.lifetime,
          "A pool needs one lifetime per target and modifier");
        lifetimes.set(pair, selected.lifetime);
      }
      pairs.add(pair);
      keys += pair;
      flags += selected.lifetime === "persistent" ? "P" : "N";
    }
    return { ...guard, keys, flags };
  });
  return {
    id: parent,
    helper: definition.placement === "conferred" ? "AdjConfer" : "AdjSpell",
    source,
    layout,
    prefix,
    poolView: definition.layout?.kind === "pools" ? definition.layout.view ?? "grants" : undefined,
    tracking: definition.layout?.kind === "pools" ? definition.layout.tracking : undefined,
    transferLegacy: definition.layout?.kind === "pools" && !!definition.layout.transferLegacy,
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
    cases,
    hints,
    prompt,
  };
}
export type Plan = ReturnType<typeof lower>;
