import { describeInput, integerInRange } from "../compiler/identity";
import { callable, declare, increase, procedure, set, stopIf, when } from "../compiler/effects";
import { absent, atLeast, compareText, gt, local, lt, ne, present, subtract, type Text } from "./expressions";
import { gather, groups, indexed } from "../compiler/collections";
import { trackerStore } from "../patterns/tracker-store";
import type { Plan, PooledPlan } from "../patterns/plan";

// Both files must reject an invalid tracker. Its saved layout only needs
// the distinct pairs and their lifetimes, before sorting or naming rows.
export function poolSettings(plan: Plan) {
  const { prefix, n, lifetimes } = plan;
  if (!prefix || prefix.length > 5) throw Error("Pool prefix requires 1 to 5 ID characters: " + describeInput(prefix));
  if (plan.reroll && plan.mode !== "sample") {
    throw Error("Reroll needs a sampled pool");
  }
  const { cost = 1,spendOn = "deactivate",concurrency = "exclusive",disabled = "pause",canActivate } = plan.tracking?.policy ?? {};
  if (!integerInRange(cost, 1, n)) throw Error("Invalid activation cost: " + describeInput(cost));
  if (plan.tracking?.editor === "counters" && cost !== 1)
    throw Error("The Max and Used editor requires one charge per use. Received cost "+cost);
  if (plan.tracking?.policy && cost > plan.maxCharges) throw Error("No consumable pool can pay the activation cost of " + cost);
  if (spendOn !== "activate" && spendOn !== "deactivate") throw Error("Unknown spending policy: " + spendOn);
  if (concurrency !== "exclusive" && concurrency !== "independent") throw Error("Unknown concurrency policy: " + concurrency);
  if (disabled !== "pause" && disabled !== "release") throw Error("Unknown disabled policy: " + disabled);
  const policy = { cost,prepaid: spendOn === "activate",exclusive: concurrency === "exclusive",pause: disabled === "pause",canActivate };
  const storage = plan.tracking?.storage;
  if (storage && !/^[A-Z][0-9]$/.test(storage.version))
    throw Error("Invalid tracker storage version: " + describeInput(storage.version));
  if (storage?.capacity !== undefined && !integerInRange(storage.capacity, 3, storage.field?.id === "Notes" || !storage.field ? 64 : Number.MAX_SAFE_INTEGER))
    throw Error("Invalid tracker storage capacity: " + describeInput(storage.capacity));
  const field = storage?.field?.id;
  if (field && ["pduration","psource","abtext","abtext2","livename"].includes(field.toLowerCase()))
    throw Error("Tracker field conflicts with Adjust or the tracker display: "+field);
  const slots = [...lifetimes.values()].filter(lifetime => lifetime === "consumable").length;
  const state = trackerStore(lifetimes.size,slots,n,plan.tracking?.storage);
  return { prefix, policy, state };
}

export function poolPlan(plan: PooledPlan) {
  const { prefix, policy, state } = poolSettings(plan);
  const { checks, mods, lifetimes } = plan;
  const { cost } = policy;
  const instructions = cost === 1 && !policy.prepaid ? "Activate for one roll. Uncheck to spend one use." :
    (policy.prepaid ? "Check" : "Uncheck")+" to spend "+cost+(cost === 1 ? " use." : " uses.");
  let slots = 0;
  const pairs = checks.flatMap(check => mods.filter(mod => lifetimes.has(plan.pairKey(check.key,mod.key)))
    .map(mod => ({ check,mod })));
  const pools = groups(pairs,pair => pair.check.key).flatMap(({ id: key,items }) => {
    const { label,picks,apply } = items[0]!.check;
    const persistent = (k: string) => lifetimes.get(plan.pairKey(key,k)) === "persistent";
    const order = (m: typeof mods[number]) => m.operation === "program" ? 0 : m.delta;
    const options = items.map(item => item.mod)
      .sort((a, b) => Number(persistent(a.key)) - Number(persistent(b.key)) || order(a)-order(b));
    return options.map(mod => {
      const pair = plan.pairKey(key,mod.key);
      const consumable = !persistent(mod.key);
      const amount = mod.operation === "program" ? "" : (mod.delta > 0 ? "+" : "") + mod.delta;
      return {
        consumable, picks, ...(apply && { apply }), mod, key: pair, slot: consumable ? slots++ : -1,
        checkKey: key, target: label, label: amount ? label + " " + amount : label,
      };
    });
  });
  const entries = pools.map((pool, index) => {
    const ambiguous = pools.some(other => other !== pool && other.label === pool.label);
    const label = ambiguous ? pool.target+" "+pool.mod.label : pool.label;
    return { ...pool,index,label,ambiguous };
  });
  const consumables = entries.filter(p => p.consumable);
  const allocated = local("allocated"), occupied = local("occupied"), payable = local("payable");
  const grant = local("checkgrant"), spent = local("checkspent"), remaining = local("remaining");
  const expires = plan.endWhen === "allConsumed";
  const trackBusy = policy.exclusive || (expires && policy.prepaid);
  const awardPositions = consumables.map(p => state.counts.start+p.index);
  // A doneif inside a Hero Lab procedure returns to the caller. Leave
  // the caller's negative sentinel untouched until every check passes.
  const signature = {poolData:"string",poolTotal:"number"} as const;
  const validate = procedure(prefix + "Check", {
    ...signature, poolGrants:"string", poolGiven:"number", poolLeft:"number", poolEnded:"number",
  }, ({ poolData,poolTotal,poolGrants,poolGiven,poolLeft,poolEnded }) => [
    ...state.layout.check(poolData),
    declare(allocated),
    ...indexed(poolData,entries.length,1,state.counts.start).total(allocated, entry => state.codec.decode(entry)),
    stopIf(gt(allocated, plan.n)),
    set(poolGrants,gather(poolData,awardPositions)),set(poolGiven,0),set(poolLeft,0),set(poolEnded,0),
    ...(slots ? [
      ...[grant,spent,remaining].map(declare),
      // The same evaluation validates both the saved and proposed readings.
      // A second call retains scratch locals unless we reset them here.
      ...(trackBusy ? [declare(occupied),set(occupied,0)] : []),
      ...(expires ? [declare(payable),set(payable,0)] : []),
      ...indexed(poolData,slots,1,state.status.start).each((status,slot) => [
        set(grant,state.read(poolGrants,slot)),set(spent,state.readSpent(poolData,slot)),
        stopIf(gt(spent,grant)),set(remaining,subtract(grant,spent)),
        increase(poolGiven,grant),increase(poolLeft,remaining),
        ...(trackBusy ? [when(ne(compareText(status,"R"),0),[increase(occupied,1)])] : []),
        ...(expires ? [when(atLeast(remaining,cost),[increase(payable,1)])] : []),
      ]),
      ...(policy.exclusive ? [stopIf(gt(occupied,1))] : []),
      // A prepaid use still counts while active or paused. An entirely
      // persistent reading has no charges to exhaust.
      ...(expires ? [
        ...(policy.prepaid ? [increase(payable,occupied)] : []),
        when(present(poolGiven),[when(absent(payable),[set(poolEnded,1)])]),
      ] : []),
    ] : []),
    set(poolTotal, allocated),
  ]);
  const { poolTotal,poolGrants,poolGiven,poolLeft,poolEnded } = validate.parameters;
  const inspect = (poolData:Text) => [validate.invoke({ poolData,poolTotal:-1 }),stopIf(lt(poolTotal,0))];
  // A button needs only the allocation count. Hero Lab returns the
  // other results only to callers that declare them.
  const check = callable(validate.definition.id,signature);
  const verify = [check.invoke({poolData:state.layout.backing,poolTotal:-1}),stopIf(lt(poolTotal,0))];
  const summarize = inspect(state.layout.backing);
  const choices = [...new Set(plan.cases.map(c => c.input).filter(c => c !== "DRAW"))];
  return {
    ...plan, policy,instructions,prefix, choices, state: { ...state, verify,inspect,summarize,allocated:poolTotal,
      awards:poolGrants, granted:poolGiven, left:poolLeft, ended:poolEnded }, size: slots, pools: entries,
    validator: validate.definition,
    consumables, ongoing: entries.filter(p => !p.consumable),
    entity: prefix + "Ent", abilityId: prefix + "Use",
  };
}

export type PoolPlan = ReturnType<typeof poolPlan>;
