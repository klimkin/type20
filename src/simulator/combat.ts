import { attacks } from "./advancement";
import { equipped, type Equipment, type Item } from "./equipment";
import { explain, type Change, type Contribution } from "./pathfinder";
import type { Total } from "./index";

export type Strike = {
  weapon: string;
  mode: "single" | "full" | "twoHanded" | "twoWeapon";
  offHand?: string;
  twoWeaponFighting?: boolean;
  ammunition?: string;
  use?: boolean;
  critical?: boolean;
  precisionEligible?: boolean;
  outcomes?: readonly { hit: boolean; critical?: boolean; precisionEligible?: boolean; target?: string }[];
  flanking?: boolean;
  cover?: "partial" | "normal" | "improved";
  concealment?: "partial" | "total";
  touch?: boolean;
  opportunity?: boolean;
};
type Context = {
  equipment?: Equipment;
  totals: Record<string, Total>;
  modifiers: Record<string, number>;
  bab?: number;
  sneakAttack: number;
  training: Readonly<Record<string,number>>;
  mastery?: string;
  problems: string[];
  local: Record<string, { attack: number; damage: number }>;
  unresolved: string[];
  enhancements: { attack: Change[]; damage: Change[] };
};

// Core Rulebook, Combat, Full Attack and Two-Weapon Fighting. A row is
// one attack. The caller decides which rolls hit and confirm a critical.
export function strikes(context: Context, input: Strike) {
  const { equipment, bab, sneakAttack, modifiers, totals } = context;
  const reasons = [...context.problems];
  const decisions: string[] = [];
  const rows: { instance: string; attack: number; dice: number; sides: number; bonus: number;
    hit?: boolean; target?: string; bonusSource?: string; threat: number; damageTypes: readonly string[]; criticalMultiplier: number;
    automaticallyConfirms: boolean; confirmation: number; defense: string; cover: number; missChance: number;
    enhancementSources: { attack: Contribution[]; damage: Contribution[] };
    precisionDice: number; precisionSides: number; multiplier: number; attackTerms: Record<string,number>; damageTerms: Record<string,number> }[] = [];
  const costs: { instance: string; before: number; after: number }[] = [];
  const items = equipment?.items ?? [];
  const held = items.filter(equipped);
  const primary = held.find(i => i.instance === input.weapon);
  const secondary = held.find(i => i.instance === input.offHand);
  const dual = input.mode === "twoWeapon";
  const twoHands = input.mode === "twoHanded" || primary?.weapon?.grip === "two";
  if (!primary?.weapon) reasons.push("Equip the weapon");
  if (twoHands && (primary?.weapon?.grip === "light" ||
    held.some(i => i !== primary && (i.weapon || (i.defense?.kind === "shield" && !i.defense.freeHand)))))
    reasons.push("Two free hands required");
  if (dual && (!secondary?.weapon || primary === secondary || twoHands))
    reasons.push("Equip a distinct off-hand weapon");
  if (bab === undefined || totals.Attack?.value === undefined || totals.Damage?.value === undefined)
    reasons.push("Missing attack base or modifiers");
  if (input.opportunity && (input.mode !== "single" || input.cover || input.concealment === "total"))
    reasons.push("Opportunity attacks require a single attack without cover or total concealment");
  if (input.opportunity && primary?.weapon?.ranged)
    reasons.push("Opportunity attacks require a melee weapon");
  function add(item: Item, off: boolean) {
    const weapon = item.weapon!;
    const key = Object.hasOwn(context.local, item.instance) ? item.instance : item.id;
    const unavailable = [item.instance,key].find(id => context.unresolved.includes(id));
    if (unavailable) {
      reasons.push("Unresolved weapon bonus: " + unavailable);
      return;
    }
    const local = context.local[key];
    const { enhancement = 0, grip, ranged, strength = ranged ? "none" : "full" } = weapon;
    const ability = ranged ? modifiers.aDEX : modifiers.aSTR;
    const str = modifiers.aSTR;
    if (ability === undefined || (strength !== "none" && str === undefined)) {
      reasons.push("Missing weapon ability");
      return;
    }
    const penalty = dual ? (off ? -10 : -6) + (secondary?.weapon?.grip === "light" ? 2 : 0)
      + (input.twoWeaponFighting ? off ? 6 : 2 : 0) : 0;
    // inherit() includes the general winner in the general term and
    // only the excess in the local term. Pull both out before applying
    // the winner of the combined competition with the physical item.
    const printed: Change[] = enhancement ? [{ id: item.id, instance: item.instance, name: item.id, timing: "Equipment",
      target: key, field: "BonEnhance", amount: enhancement }] : [];
    const enhancementSources = {
      attack: explain([...context.enhancements.attack,...printed],[key,"Attack"]),
      damage: explain([...context.enhancements.damage,...printed],[key,"Damage"]),
    };
    function terms(stat: "attack" | "damage", group: "Attack" | "Damage") {
      const bonuses = enhancementSources[stat];
      const rules = bonuses.filter(source => source.timing !== "Equipment");
      const general = Math.max(0, ...rules.filter(source => source.target === group).map(source => source.amount));
      const excess = Math.max(general, ...rules.map(source => source.amount)) - general;
      return { weapon: (local?.[stat] ?? 0) - excess, general: totals[group]!.value! - general,
        enhancement: bonuses.reduce((sum, source) => sum + source.applied, 0) };
    }
    const training = Math.max(0,...(weapon.groups ?? []).map(id => context.training[id] ?? 0));
    const mastery = context.mastery === item.id;
    const attackTerms = { ...terms("attack","Attack"), ability, training, flanking: input.flanking && !ranged ? 2 : 0,
      twoWeapon: penalty, proficiency: weapon.proficient ? 0 : -4 };
    const scale = off ? 0.5 : twoHands && grip !== "light" ? 1.5 : 1;
    const damage = strength === "none" ? 0 : str! < 0 ? str! : strength === "penalty" ? 0 : Math.floor(str! * scale);
    const damageTerms = { strength: damage, training, ...terms("damage","Damage") };
    const sum = (terms: Record<string,number>) => Object.values(terms).reduce((total,n) => total + n,0);
    const threat = weapon.threat ?? 20;
    if (!Number.isInteger(threat) || threat < 2 || threat > 20 || !Number.isInteger(weapon.critical) || weapon.critical < 2)
      reasons.push("Invalid critical profile");
    const criticalMultiplier = weapon.critical + Number(mastery);
    const series = off || input.mode === "single" ? [bab!] : attacks(bab!);
    for (const base of series) {
      const outcome = input.outcomes?.[rows.length];
      const hit = outcome?.hit !== false;
      const multiplier = !hit ? 0 : (input.outcomes ? outcome?.critical : input.critical) ? criticalMultiplier : 1;
      const eligible = input.outcomes ? outcome?.precisionEligible : input.precisionEligible;
      const attack = base + sum(attackTerms);
      rows.push({ instance: item.instance, attack, confirmation: attack, threat, criticalMultiplier,
        ...(local && {bonusSource:key}),
        damageTypes: weapon.damageTypes ?? [], automaticallyConfirms: mastery,
        ...(outcome && { hit, ...(outcome.target && { target: outcome.target }) }),
        defense: input.touch ? "touch" : "ac", cover: input.cover ? { partial: 2, normal: 4, improved: 8 }[input.cover] : 0,
        missChance: input.concealment === "total" ? 50 : input.concealment ? 20 : 0,
        attackTerms: { bab: base, ...attackTerms }, damageTerms, enhancementSources,
        dice: multiplier * weapon.dice, sides: weapon.sides, multiplier, bonus: multiplier * sum(damageTerms),
        precisionDice: hit && !input.concealment && eligible ? sneakAttack : 0, precisionSides: 6 });
    }
    if (weapon.ammunition) {
      const stack = items.find(i => i.id === weapon.ammunition && i.instance === input.ammunition &&
        i.location !== "dropped" && i.location !== "consumed");
      const quantity = stack?.quantity ?? 1;
      const cost = costs.find(c => c.instance === stack?.instance);
      if (!stack || (cost?.after ?? quantity) < series.length) reasons.push("Insufficient ammunition");
      else if (cost) cost.after -= series.length;
      else costs.push({ instance: stack.instance, before: quantity, after: quantity - series.length });
    }
  }
  if (!reasons.length) {
    add(primary!, false);
    if (dual) add(secondary!, true);
    if (input.outcomes && (input.outcomes.length !== rows.length || rows.some(row => typeof row.hit !== "boolean")))
      reasons.push("Expected one hit result per strike");
  }
  if (!reasons.length && sneakAttack && !input.concealment) {
    if (input.outcomes) {
      for (const [index,outcome] of input.outcomes.entries())
        if (outcome.hit && outcome.precisionEligible === undefined)
          decisions.push("Precision eligibility for strike " + (index + 1));
    } else if (input.precisionEligible === undefined) decisions.push("Is the target eligible for precision damage?");
  }
  const available = !reasons.length && !decisions.length;
  return { available, reasons, decisions, rows, hits: rows.filter(row => row.hit), costs: available && input.use ? costs : [] };
}

export type Health = {
  hp: number;
  maximum: number;
  constitution: number;
  temporary?: number;
  nonlethal?: number;
  stable?: boolean;
};
export type DefenseEffect =
  | { instance: string; kind: "protection"; energy: string; remaining: number }
  | { instance: string; kind: "resistance"; energy: string; amount: number }
  | { instance: string; kind: "reduction"; bypass: string; amount: number };
export type Injury = {
  amount: number;
  energy?: string;
  nonlethal?: boolean;
  properties?: readonly string[];
};
export function condition({ hp, temporary = 0, nonlethal = 0, constitution, stable }: Health) {
  if (hp <= -constitution) return "dead";
  if (hp < 0) return stable ? "stable" : "dying";
  const current = hp + temporary;
  if (nonlethal > current) return "unconscious";
  if (current === 0) return "disabled";
  return current === nonlethal ? "staggered" : "conscious";
}

export function incapacitated(health?: Health) {
  if (!health) return [];
  const state = condition(health);
  return ["dying","dead","stable","unconscious"].includes(state) ? ["Cannot act while " + state] : [];
}

// Protection from Energy absorbs first. Resistance and DR each use
// the best applicable source. Temporary HP are lost before ordinary HP.
export function damage(health: Health, effects: readonly DefenseEffect[], hit: Injury) {
  if (!Number.isSafeInteger(hit.amount) || hit.amount < 0) throw Error("Invalid damage");
  let amount = hit.amount;
  const absorbed: { instance: string; amount: number }[] = [];
  const expired: string[] = [];
  const absorb = (instance: string, maximum: number) => {
    const taken = Math.min(amount, maximum);
    if (taken) absorbed.push({ instance, amount: taken });
    amount -= taken;
    return taken;
  };
  const ordered = [...effects].sort((a,b) => a.instance < b.instance ? -1 : a.instance > b.instance ? 1 : 0);
  const ward = ordered.filter(e => e.kind === "protection" && e.energy === hit.energy)
    .sort((a,b) => (b.kind === "protection" ? b.remaining : 0) - (a.kind === "protection" ? a.remaining : 0))[0];
  const after = effects.flatMap((effect): DefenseEffect[] => {
    if (effect !== ward || effect.kind !== "protection") return [effect];
    const remaining = effect.remaining - absorb(effect.instance, effect.remaining);
    if (remaining) return [{ ...effect, remaining }];
    expired.push(effect.instance);
    return [];
  });
  const best = ordered.filter(e => e.kind === "resistance" ? e.energy === hit.energy :
    e.kind === "reduction" && !hit.energy && !hit.properties?.includes(e.bypass))
    .sort((a,b) => ("amount" in b ? b.amount : 0) - ("amount" in a ? a.amount : 0))[0];
  if (best && "amount" in best) absorb(best.instance, best.amount);
  const next = { ...health };
  if (hit.nonlethal) {
    const total = (health.nonlethal ?? 0) + amount;
    next.nonlethal = Math.min(health.maximum, total);
    amount = total - next.nonlethal;
  }
  if (next.temporary) next.temporary -= absorb("temporary", next.temporary);
  next.hp -= amount;
  if (amount) next.stable = false;
  return { health: next, condition: condition(next), effects: after, expired, absorbed };
}

export function recover(health: Health, action: "stabilize" | "failedCheck" | number) {
  const next = { ...health };
  if (condition(health) !== "dead") {
    if (typeof action === "number") {
      if (!Number.isSafeInteger(action) || action < 0) throw Error("Invalid healing");
      next.hp = Math.min(health.maximum, health.hp + action);
      next.nonlethal = Math.max(0, (health.nonlethal ?? 0) - action);
      if (action > 0) next.stable = true;
    } else if (condition(health) === "dying") {
      if (action === "stabilize") next.stable = true;
      else next.hp--;
    }
  }
  return { health: next, condition: condition(next) };
}
