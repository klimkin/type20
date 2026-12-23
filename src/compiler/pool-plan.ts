import { allocate, digits, flags } from "./packed";
import { counters } from "./saved-state";
import type { Plan } from "./plan";

export function poolPlan(plan: Plan) {
  const { prefix, n, checks, mods, lifetimes } = plan;
  if (!prefix || prefix.length > 5) throw Error("Pool prefix requires 1 to 5 ID characters");
  if (n > 9) throw Error("Pool counts require a single digit");
  if (plan.reroll && (plan.mode !== "sample" || plan.poolView !== "effects")) {
    throw Error("Reroll needs a sampled pool with the effects view");
  }
  let slots = 0;
  const pools = checks.flatMap(({ key, label, picks }, row) => {
    const persistent = (k: string) => lifetimes.get(key + k) === "persistent";
    const options = mods.filter(mod => lifetimes.has(key + mod.key))
      .sort((a, b) => Number(persistent(a.key)) - Number(persistent(b.key)) || a.delta - b.delta);
    if (options.length > 3) throw Error("Pool editor supports up to three modifiers per check");
    return options.map((mod, column) => {
      const pair = key + mod.key;
      const consumable = !persistent(mod.key);
      const id = prefix + "C" + row + column;
      const amount = (mod.delta > 0 ? "+" : "") + mod.delta;
      return {
        id, row, column, consumable, picks, mod, key: pair, slot: consumable ? slots++ : -1,
        target: label, label: label + " " + amount,
      };
    });
  });
  if (!slots || slots > 15 || checks.length > 9) throw Error("Pool editor supports 1-15 consumable pools and up to 9 checks");
  const layout = allocate("P1",{
    counts: digits(pools.length), status: flags("RAP",slots), spent: digits(slots),
  });
  const state = { ...counters(layout), ...layout.fields, layout };
  const entries = pools.map((pool, index) => ({ ...pool, index, count: "(" + state.digit(index) + ")" }));
  const choices = [...new Set(plan.cases.map(c => c.input).filter(c => c !== "DRAW"))];
  if (plan.poolView === "effects" && (choices.length > 6 || choices.some(c => c.length > 6))) {
    throw Error("The effects view supports up to six choice buttons of six characters each");
  }
  return {
    ...plan, prefix, choices, state, size: slots, pools: entries,
    consumables: entries.filter(p => p.consumable), ongoing: entries.filter(p => !p.consumable),
    entity: prefix + "Ent", panel: prefix + "Form", abilityId: prefix + "Use",
  };
}

export type PoolPlan = ReturnType<typeof poolPlan>;
