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
        caption: "gizmo.child[" + id + "].field[livename].text",
        count: "gizmo.child[" + id + "].field[pAdjust].value",
        status: "gizmo.child[" + id + "].field[abText].text",
      };
    });
  });
  if (!slots || slots > 15 || checks.length > 9) throw Error("Pool editor supports 1-15 consumable pools and up to 9 checks");
  // Keep the saved state length distinct from the initial draw's three bytes per card.
  let size = slots;
  while (size * 2 === n * 3 || plan.cases.some(c => c.input.length === size * 2)) size++;
  if (size > 15) throw Error("Pool state exceeds the 30-character limit");
  const switchId = prefix + "Edit";
  const controller = "gizmo.child[" + switchId + "]";
  const choices = [...new Set(plan.cases.map(c => c.input).filter(c => c !== "DRAW"))];
  if (plan.poolView === "effects" && (choices.length > 6 || choices.some(c => c.length > 6))) {
    throw Error("The effects view supports up to six choice buttons of six characters each");
  }
  return {
    ...plan, prefix, size, pools, consumables: pools.filter(p => p.consumable),
    ongoing: pools.filter(p => !p.consumable),
    entity: prefix + "Ent", panel: prefix + "Form", layoutId: prefix + "View",
    title: prefix + "Title", template: prefix + "Cell", switchId, controller, choices,
    selection: "gizmo.child[" + pools[0]!.id + "].field[pSource].text",
    history: (plan.poolView === "effects" ? controller : "gizmo.child[" + pools[0]!.id + "]") + ".field[pDuration].text",
  };
}

export type PoolPlan = ReturnType<typeof poolPlan>;
