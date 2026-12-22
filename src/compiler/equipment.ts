import type { NativeRecord } from "../adjustment";
import { evaluate, key } from "./records";

export type EquippedEffect =
  | { skill: NativeRecord<"skill">; bonus: "competence" | "enhancement"; amount: number }
  | { channel: "positive" | "negative"; extraDice: number };

export function equippedEffects(effects: readonly EquippedEffect[]) {
  const early: string[] = [], late: string[] = [];
  for (const effect of effects) {
    if ("skill" in effect) {
      early.push(`#${effect.bonus}bonus[hero.childfound[${key(effect.skill.id)}], ${effect.amount}]`);
    } else {
      late.push(`foreach pick in hero from Ability where "Helper.Channel${effect.channel === "positive" ? "Pos" : "Neg"}"
  eachpick.field[abValue2].value += ${effect.extraDice}
nexteach`);
    }
  }
  const equipped = (lines: string[]) => `if (field[gIsEquip].value <> 0) then\n  ${lines.join("\n").replaceAll("\n","\n  ")}\nendif`;
  return [
    ...(early.length ? [evaluate({ phase: "PreLevel", priority: 5000 }, equipped(early))] : []),
    ...(late.length ? [evaluate({ phase: "PostLevel", priority: 19000, ...(early.length && { index: 2 }) }, equipped(late))] : []),
  ];
}
