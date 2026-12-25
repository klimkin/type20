import { modifier, effectTarget, type Check, type Modifier } from "../dsl";
import { child,each,multiply,numberField,type Numeric,type Target,type Filter } from "./expressions";
import { decrease,forEachPick,increase } from "../compiler/effects";
import { modify } from "./macros";
import type { Amount, Collection } from "../adjustment";

function applyModifier(target: Target,mod: Modifier,stacks: Numeric) {
  if (mod.operation === "maximum") return modify("bonus",mod.field,target,mod.delta,true);
  return (mod.delta < 0 ? decrease : increase)(numberField(mod.field,target),multiply(stacks,Math.abs(mod.delta)));
}

export function collectionCheck(key: string,label: string,source: Collection,filter?: Filter) {
  return effectTarget(key,label,(mod,stacks) => [forEachPick(source,[applyModifier(each,mod,stacks)],filter)]);
}

export function checkGroup(key: string,label: string,...members: Check[]): Check {
  const picks = [...new Set(members.filter(m => !m.apply).flatMap(m => m.picks))];
  const handlers = [...new Set(members.flatMap(m => m.apply ? [m.apply] : []))];
  if (!handlers.length) return { key,label,picks };
  return effectTarget(key,label,(mod,stacks) => [
    ...picks.map(id => applyModifier(child(id),mod,stacks)),...handlers.flatMap(run => run(mod,stacks)),
  ]);
}

function check<const K extends string, const I extends string>(key: K, label: string, id: I, type: string, displayName = label) {
  return {
    key, label, picks: [id], check: true,
    kind: "stat", target: { kind: "fixed", type, id, displayName }, field: "Bonus", step: "checks",
  } as const;
}

const d20Checks = {
  attack: check("A", "Attack", "Attack", "attack"),
  reflex: check("R", "Reflex", "svRef", "save"),
  fortitude: check("F", "Fortitude", "svFort", "save"),
  skills: check("S", "Skills", "AllSkills", "skills", "all skills"),
  will: check("W", "Will", "svWill", "save"),
  initiative: check("I", "Initiative", "Initiative", "initiative"),
} as const satisfies Record<string, Check>;

export const abilityNames = {
  STR: "Strength", DEX: "Dexterity", CON: "Constitution", INT: "Intelligence", WIS: "Wisdom", CHA: "Charisma",
} as const;
export type AbilityScore = keyof typeof abilityNames;
function checkedScore(score: AbilityScore) {
  if (!Object.hasOwn(abilityNames, score)) throw Error("Invalid ability score: " + score);
  return score;
}
export function abilityId(score: AbilityScore) {
  return `a${checkedScore(score)}` as const;
}
export type ConferredTarget = Check
  | { readonly kind: "concentration" | "overcomeSpellResistance" | "abilities" }
  | { readonly kind: "ability"; readonly score: AbilityScore };

export type SaveCheck = typeof checks["saves" | "fortitude" | "reflex" | "will"];

export const checks = {
  ...d20Checks,
  anyD20: checkGroup("D","Any d20",...Object.values(d20Checks)),
  saves: check("saves", "Saves", "svAll", "save", "all saves"),
  knowledge: check("knowledge", "Knowledge skills", "AllKnow", "skills"),
  concentration: { kind: "concentration" },
  overcomeSpellResistance: { kind: "overcomeSpellResistance" },
  abilities: { kind: "abilities" },
  ability(score: AbilityScore) {
    return { kind: "ability", score: checkedScore(score) } as const;
  },
} as const;

// Keep the one-character keys stable for saved characters.
function code(keys: string, n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw RangeError("Expected a positive magnitude");
  return keys.charAt(n - 1) || keys+"-"+n;
}

export type CheckBonus = Readonly<{ type: "luck" | "morale"; amount: number }>;

function typedBonus<T extends CheckBonus["type"]>(type: T, keys: string, amount: number) {
  const stacking = type === "luck" ? "Luck" : "Morale";
  if (!Number.isSafeInteger(amount) || !amount) throw RangeError("Expected a signed check modifier");
  // Conferred checks accept penalties. A maximum-stacking tracker still needs a positive magnitude.
  const tracker = () => modifier({
    key: code(keys, amount),
    field: "Bon" + stacking,
    operation: "maximum",
    delta: amount,
    label: `+${amount} ${stacking.toLowerCase()}`,
  });
  return {
    type, amount,
    consumable: () => tracker().consumable(),
    persistent: () => tracker().persistent(),
  };
}

export function luck(n: number): ReturnType<typeof typedBonus<"luck">>;
export function luck(n: Amount): { type: "luck"; amount: Amount };
export function luck(n: Amount) {
  return typeof n === "number" ? typedBonus("luck", "123456789", n) : { type: "luck", amount: n } as const;
}

export function penalty(n: number) {
  return modifier({
    key: code("-BCDEFGHI", n),
    field: "Penalty",
    operation: "add",
    delta: -n,
    label: `-${n}`,
  });
}

export function morale(n: number): ReturnType<typeof typedBonus<"morale">>;
export function morale(n: Amount): { type: "morale"; amount: Amount };
export function morale(n: Amount) {
  return typeof n === "number" ? typedBonus("morale", "LMNOPQRST", n) : { type: "morale", amount: n } as const;
}
