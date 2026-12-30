import { damage, recover, type Health } from "./combat";
import { modifier } from "./advancement";
import type { Effect } from "./time";
import type { Spell } from "./magic";
import { equipped, type Equipment } from "./equipment";

// A wielder can release one hand from a two-handed grip for casting.
// Two separate weapons or a weapon and a shield still occupy both hands.
export function castingHands(hands:number, equipment?:Equipment) {
  return hands - Number(equipment?.items.some(item => equipped(item) && item.weapon?.grip === "two") ?? false);
}

export type Components = {
  verbal?:boolean;
  somatic?:boolean;
  material?:boolean;
  materialGP?:number;
  focus?:string;
  focusGP?:number;
  divineFocus?:boolean;
};

export type CastingInput = {
  held?:HeldCharge;
  components?: { speech?:boolean; freeHand?:boolean; pouch?:boolean; materialGP?:number; focus?:boolean; focusGP?:number; divineFocus?:boolean };
  defensive?:boolean;
  concentrationRoll?:number;
  failureRoll?:number;
  hold?:boolean;
  counter?: { spell:string; level:number; readied:boolean; inRange:boolean; identified?:boolean; casterLevel?:number; roll?:number };
  dispel?: { effect:Effect; roll?:number };
};
export type HeldCharge = { instance:string; spell:string; source:string; actor?:string; effect?:Omit<Effect,"targets"> };

export function deliver(charge:HeldCharge, target:string, hit:boolean) {
  if (!target || typeof hit !== "boolean") throw Error("Supply a target and touch outcome");
  return { spell:charge.spell, target, discharged:hit, ...(!hit && { held:charge }),
    effects:hit && charge.effect ? [{...charge.effect,targets:[target]}] : [] };
}

export type CastCheck = {purpose:string; dc:number; modifier?:number; passed?:boolean};
export function castingChecks(input:CastingInput, parts:Components | undefined, failure:number,
  concentration:number | undefined, effective:number, reasons:string[], decisions:string[], checks:CastCheck[],
  somatic:boolean | undefined) {
  const supplied = input.components;
  if (parts?.material && supplied?.pouch === false) reasons.push("Material component required");
  if (parts?.focus && supplied?.focus === false) reasons.push("Required focus: " + parts.focus);
  if (parts?.divineFocus && supplied?.divineFocus === false) reasons.push("Divine focus required");
  for (const id of ["materialGP","focusGP"] as const) {
    const cost = parts?.[id];
    if (!cost) continue;
    const amount = supplied?.[id];
    if (amount === undefined) decisions.push("Confirm " + id + " of " + cost);
    else if (!Number.isFinite(amount) || amount < cost) reasons.push("Insufficient " + id);
  }
  if (reasons.length || decisions.length) return;
  function roll(purpose:string, sides:number, die:number | undefined, dc:number, bonus:number) {
    if (die !== undefined && (!Number.isInteger(die) || die < 1 || die > sides)) {
      reasons.push("Invalid d" + sides + " result");
      return;
    }
    const passed = die === undefined ? undefined : die + bonus >= dc;
    checks.push({purpose,dc,modifier:bonus,...(passed !== undefined && {passed})});
    if (passed === undefined) decisions.push("Roll d" + sides + " for " + purpose);
    if (passed === false) return purpose;
  }
  if (input.defensive) {
    if (concentration === undefined) {
      reasons.push("Unresolved defensive concentration");
      return;
    }
    const failed = roll("defensive casting",20,input.concentrationRoll,15 + 2*effective,concentration);
    if (failed || reasons.length || decisions.length) return failed;
  }
  if (failure > 0 && somatic !== false) {
    if (somatic === undefined) reasons.push("Missing somatic component metadata");
    else return roll("arcane spell failure",100,input.failureRoll,Math.min(100,failure)+1,0);
  }
}

export function validateResponse(input:CastingInput, spell:Spell, id:string, source:string,
  reasons:string[], decisions:string[], checks:CastCheck[]) {
  const { counter,dispel } = input;
  if (!counter && !dispel) return;
  if ((counter && dispel) || input.hold) reasons.push("Choose one spell response");
  if (counter) {
    if (!counter.readied || !counter.inRange) reasons.push("Counter requires a readied action and range");
    if (!spell.dispel) {
      if (counter.spell !== id && !spell.counters?.includes(counter.spell)) reasons.push("Spell cannot counter this casting");
      if (!Number.isInteger(counter.level) || counter.level < 0 || counter.level > 9) reasons.push("Invalid incoming level");
      if (counter.identified === false) reasons.push("Spell identification failed");
      if (counter.identified === undefined) {
        checks.push({purpose:"identify",dc:15 + counter.level});
        decisions.push("Resolve Spellcraft to identify the spell");
      }
      return;
    }
  }
  if (!spell.dispel) reasons.push("Dispel spell required");
  const target = dispel?.effect;
  if (target?.source === source) return;
  const level = target?.casterLevel ?? counter?.casterLevel;
  if (!level || !Number.isSafeInteger(level) || level < 1) {
    reasons.push("Missing target caster level");
    return;
  }
  const die = dispel?.roll ?? counter?.roll;
  if (die !== undefined && (!Number.isInteger(die) || die < 1 || die > 20)) reasons.push("Invalid dispel roll");
}

export function resolveResponse({counter,dispel}:CastingInput, spell:Spell, cl:number, source:string,
  decisions:string[], checks:CastCheck[]) {
  if (!spell.dispel || dispel?.effect.source === source) return true;
  const level = (dispel?.effect.casterLevel ?? counter?.casterLevel)!;
  const die = dispel?.roll ?? counter?.roll;
  const passed = die === undefined ? undefined : die + cl >= 11 + level;
  checks.push({purpose:"dispel",dc:11+level,modifier:cl,...(passed !== undefined && {passed})});
  if (passed === undefined) decisions.push("Roll caster level check to dispel");
  return passed;
}

export type ChannelArea = {
  self:string;
  includeSelf:boolean;
  holySymbol:boolean;
  exclude?:readonly string[];
  targets:readonly {id:string; kind:"living"|"undead"; distance:number; saved?:boolean; health?:Health}[];
  amount?:number;
};

export function recipients(area:ChannelArea, category:string, heal:boolean, dice:number, selective:boolean,
  charisma:number | undefined, reasons:string[]) {
  const excluded = area.exclude ?? [];
  const targets = area.targets;
  const ids = new Set(targets.map(t => t.id));
  if (!area.holySymbol) reasons.push("Holy symbol required");
  if (!area.self || (area.includeSelf && !ids.has(area.self))) reasons.push("Missing channel self");
  if (ids.size !== targets.length || targets.some(t => !t.id || !Number.isFinite(t.distance) || t.distance < 0 ||
      (t.id === area.self && t.distance !== 0))) reasons.push("Invalid channel targets");
  const eligible = targets.filter(t => t.kind === category && t.distance <= 30 && (area.includeSelf || t.id !== area.self));
  if (excluded.length && (!selective || charisma === undefined || excluded.length > modifier(charisma) ||
    new Set(excluded).size !== excluded.length || excluded.some(id => !eligible.some(t => t.id === id))))
    reasons.push("Invalid selective channel exclusions");
  const amount = area.amount;
  if (amount !== undefined && (!Number.isInteger(amount) || amount < dice || amount > 6*dice))
    reasons.push("Invalid channel roll");
  if (reasons.length) return [];
  return eligible.filter(t => !excluded.includes(t.id)).map(t => {
    if (t.kind === "undead" && t.health && t.health.hp <= 0)
      return {id:t.id,amount:0,health:t.health,condition:"destroyed"};
    if (amount === undefined || (!heal && t.saved === undefined)) return {id:t.id};
    const applied = !heal && t.saved ? Math.floor(amount / 2) : amount;
    const result = t.health && (heal ? recover(t.health,applied) : damage(t.health,[],{amount:applied,energy:"channel"}));
    return {id:t.id,amount:applied,...(result && {health:result.health,
      condition:t.kind === "undead" && result.health.hp <= 0 ? "destroyed" : result.condition})};
  });
}
