import { modifier, type Attribute, type Build, type Progression } from "./advancement";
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

// Bound possible unlocks using the remaining class levels and selections.
// A possible unlock can preserve saved spending, never authorize a use.
function pendingPool(rule:PoolRule, build:Build, replayed:number, catalog:Progression) {
  const steps = build.levels;
  if (replayed >= steps.length || (rule.class && !steps.some(s => s.class === rule.class))) return false;
  if (!rule.feature) return true;
  for (const id of new Set(steps.slice(replayed).map(s => s.class))) {
    if (rule.class && id !== rule.class) continue;
    if (!Object.hasOwn(catalog.classes,id)) return true;
    const spec = catalog.classes[id]!;
    const levels = steps.filter(s => s.class === id);
    const completed = steps.slice(0,replayed).filter(s => s.class === id).length;
    const reachable = (n:number) => n > completed && n <= levels.length;
    if (spec.features[rule.feature]?.some(reachable)) return true;
    for (const [i,step] of levels.entries()) {
      for (const [field,choices] of Object.entries(step.choices ?? {})) {
        const slots = spec.choices[field]?.filter(n => n === i+1).length ?? 0;
        for (const choice of choices.slice(0,slots)) {
          const schedule = catalog.options[field]?.[choice]?.[rule.feature];
          if (schedule?.some(n => reachable(n || i+1))) return true;
        }
      }
    }
  }
  return false;
}

export function resourcesFor(request: Request, rules: readonly PoolRule[], character: Character,
  lasting: Character["scores"], features: Record<string,number>, entries: readonly Entry[], usable: ReadonlySet<string>,
  diagnostics: Diagnostic[], incompleteProgression:boolean, progression:Progression | undefined) {
  const active = new Set([...entries.map(key),...usable]);
  const resources: Resource[] = [...request.resources ?? []];
  const unresolvedPools: Omit<Resource,"maximum">[] = [];
  const controls: Control[] = [...request.controls ?? []];
  const total = character.level ?? Object.values(character.classes ?? {}).reduce((a,b) => a+b,0);
  for (const rule of rules) {
    const level = rule.class ? character.classes?.[rule.class] : total;
    const unlocked = (!rule.class || level) && (!rule.feature || features[rule.feature]);
    // A truncated replay cannot prove that a saved pool was lost.
    // Keep its spending and recovery schedule without creating a control.
    if (!unlocked && !(incompleteProgression && request.build && progression &&
      Object.hasOwn(request.spent ?? {},rule.id) && pendingPool(rule,request.build,total,progression))) continue;
    const score = rule.ability && lasting?.[rule.ability];
    const id = rule.id;
    const state = {id,spent:request.spent?.[id] ?? 0,...(rule.recovery && {recovery:rule.recovery})};
    if (incompleteProgression || rule.ability && score === undefined || rule.perLevel && !level) {
      unresolvedPools.push(state);
      diagnostics.push({ id, instance:id, field:"pool", message:"Unresolved resource maximum" });
    } else {
      const maximum = Math.max(0,(rule.base ?? 0) + (rule.perLevel ?? 0) * (level ?? 0) +
        (score === undefined ? 0 : modifier(score)));
      resources.push({ ...state, maximum });
    }
    if (!unlocked) continue;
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
      if (!item.rule) active.add(item.instance);
      controls.push({ instance:item.instance,pool:item.instance,cost });
    }
  }
  const all = [...resources,...unresolvedPools];
  for (const id of Object.keys(request.spent ?? {})) if (!all.some(pool => pool.id === id))
    diagnostics.push({ id, instance:id, field:"pool", message:"Spent resource no longer available" });
  const pools = new Map<string, Resource>();
  const invalid = new Set<string>();
  for (const {id,spent} of unresolvedPools) {
    if (!Number.isSafeInteger(spent) || spent < 0 || all.filter(p => p.id === id).length > 1) {
      invalid.add(id);
      diagnostics.push({id,instance:id,field:"pool",message:"Invalid or duplicate pool"});
    }
  }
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
    const remaining = resource && !invalid.has(pool) ? resource.maximum - resource.spent : undefined;
    const reasons: string[] = [];
    if (!active.has(instance)) reasons.push("Unavailable source");
    if (!resource || invalid.has(pool)) reasons.push("Missing or invalid pool");
    if (!Number.isSafeInteger(cost) || cost < 1) reasons.push("Invalid cost");
    if (controls.filter(other => other.instance === instance).length > 1) reasons.push("Ambiguous control");
    if (!reasons.length && remaining !== undefined && remaining < cost) reasons.push("Insufficient uses");
    return { ...control, remaining, reasons, available: !reasons.length };
  });
  return { resources,actions,unresolvedPools, recoverable:all.filter(p => !invalid.has(p.id)) };
}
