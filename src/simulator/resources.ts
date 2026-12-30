import { modifier, type Attribute } from "./advancement";
import type { Request, Resource, Control, Diagnostic, Entry, Character } from "./index";
import { key } from "./grants";

// The package provides the formula. Saved state contains the expenditure,
// even after a level change makes that expenditure exceed the new limit.
export type PoolRule = {
  id: string;
  class?: string;
  feature?: string;
  base?: number;
  perLevel?: number;
  ability?: Attribute;
  recovery?: "rest" | "daily";
  controls: readonly { rule: string; cost: number }[];
};

export function resourcesFor(request: Request, rules: readonly PoolRule[], character: Character,
  lasting: Character["scores"], features: Record<string,number>, entries: readonly Entry[], aliases: ReadonlyMap<string,string>, diagnostics: Diagnostic[]) {
  const active = new Set(entries.map(key));
  const resources: Resource[] = [...request.resources ?? []];
  const controls: Control[] = [...request.controls ?? []];
  const total = character.level ?? Object.values(character.classes ?? {}).reduce((a,b) => a+b,0);
  for (const rule of rules) {
    const level = rule.class ? character.classes?.[rule.class] : total;
    if ((rule.class && !level) || (rule.feature && !features[rule.feature])) continue;
    const score = rule.ability && lasting?.[rule.ability];
    const id = rule.id;
    if (rule.ability && score === undefined || rule.perLevel && !level) {
      diagnostics.push({ id, instance:id, field:"pool", message:"Unresolved resource maximum" });
      continue;
    }
    const maximum = Math.max(0,(rule.base ?? 0) + (rule.perLevel ?? 0) * (level ?? 0) +
      (score === undefined ? 0 : modifier(score)));
    resources.push({ id, maximum, spent:request.spent?.[id] ?? 0, ...(rule.recovery && { recovery:rule.recovery }) });
    if (rule.feature && !rule.controls.length) {
      const instance = "feature/" + rule.feature;
      active.add(instance);
      controls.push({ instance,pool:id,cost:1 });
    }
    for (const { rule:source,cost } of rule.controls)
      for (const entry of entries) if (entry.id === source) controls.push({ instance:key(entry),pool:id,cost });
  }
  for (const item of (request.equipment ?? character.equipment)?.items ?? []) {
    if (!item.charges) continue;
    const { maximum, cost, recovery } = item.charges;
    resources.push({ id:item.instance,maximum,spent:request.spent?.[item.instance] ?? 0,...(recovery && { recovery }) });
    if (item.location === "equipped" && (item.quantity ?? 1) > 0) {
      const owner = aliases.get(item.instance);
      if (!item.rule || (owner !== undefined && active.has(owner))) active.add(item.instance);
      controls.push({ instance:item.instance,pool:item.instance,cost });
    }
  }
  for (const id of Object.keys(request.spent ?? {})) if (!resources.some(pool => pool.id === id))
    diagnostics.push({ id, instance:id, field:"pool", message:"Spent resource no longer available" });
  const pools = new Map<string, Resource>();
  const invalid = new Set<string>();
  for (const pool of resources) {
    const { id, maximum, spent } = pool;
    if (pools.has(id) || !Number.isSafeInteger(maximum) || !Number.isSafeInteger(spent) || spent < 0 || spent > maximum) {
      invalid.add(id);
      diagnostics.push({ id, instance: id, field: "pool", message: "Invalid or duplicate pool" });
    }
    pools.set(id, pool);
  }
  const actions = controls.map(control => {
    const { instance, pool, cost } = control;
    const resource = pools.get(pool);
    const remaining = resource ? resource.maximum - resource.spent : 0;
    const reasons: string[] = [];
    if (!active.has(instance)) reasons.push("Unavailable source");
    if (!resource || invalid.has(pool)) reasons.push("Missing or invalid pool");
    if (!Number.isSafeInteger(cost) || cost < 1) reasons.push("Invalid cost");
    if (controls.filter(other => other.instance === instance).length > 1) reasons.push("Ambiguous control");
    if (!reasons.length && remaining < cost) reasons.push("Insufficient uses");
    return { ...control, remaining, reasons, available: !reasons.length };
  });
  return { resources,actions };
}
