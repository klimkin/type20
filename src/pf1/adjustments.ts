import type { PickRef, Stat } from "../adjustment";

export const hero = {
  weapons: { type: "weapon", component: "BaseWep", menu: "YourWep" },
  armor: { type: "armor", component: "BaseArmor", menu: "YourArmor" },
  skills: { type: "skill", component: "BaseSkill", menu: "Skill" },
  classAbilities: { type: "ability", component: "Ability", menu: "ClassAbil" },
} as const;

export const weaponBonus = (target: PickRef<"weapon">): Stat =>
  ({ kind: "stat", target, field: "Bonus", step: "equipment" });
export const abilityDC = (target: PickRef<"ability">): Stat =>
  ({ kind: "stat", target, field: "abDC", step: "difficulty" });
export const skillBonus = (target: PickRef<"skill">): Stat =>
  ({ kind: "stat", target, field: "Bonus", step: "checks" });
