import { node } from "../adjustment/nodes";
import { integerInRange } from "../compiler/identity";
import { saveIds, signedFields } from "./bonus-fields";
import { modifier, effectTarget, type Check } from "../dsl";
import { child, each, type Filter } from "./expressions";
import { forEachPick } from "../compiler/effects";
import { applyModifier, checkMagnitude } from "./modifiers";
import type { Amount, Collection } from "../adjustment";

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

function check<K extends string, I extends string, T extends string>(key: K, label: string, id: I, type: T, displayName = label) {
  return Object.assign({ key, label, picks: [id] } as const, node({
    check: true,
    kind: "stat", target: { kind: "fixed", type, id, displayName }, field: "Bonus", step: "checks",
  }));
}

const d20Checks = {
  attack: check("A", "Attack", "Attack", "attack"),
  reflex: check("R", "Reflex", saveIds.reflex, "save"),
  fortitude: check("F", "Fortitude", saveIds.fortitude, "save"),
  skills: check("S", "Skills", "AllSkills", "skills", "all skills"),
  will: check("W", "Will", saveIds.will, "save"),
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
  saves: check("saves", "Saves", saveIds.saves, "save", "all saves"),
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
  if (!integerInRange(n, 1)) throw Error("Expected a positive magnitude");
  return keys.charAt(n - 1) || keys+"-"+n;
}

type CheckBonusType = keyof typeof signedFields;
export type CheckBonus = number | Readonly<{ type: CheckBonusType; amount: number }>;

function typedBonus<T extends CheckBonusType>(type: T, keys: string, amount: number) {
  const { bonus } = signedFields[type];
  checkMagnitude(amount);
  // Conferred checks accept penalties. A maximum-stacking tracker still needs a positive magnitude.
  const tracker = () => modifier({
    key: code(keys, amount),
    field: bonus,
    operation: "maximum",
    delta: amount,
    label: `+${amount} ${type}`,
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
