import { lookup } from "./validation";

export const categories = {
  equipment: "Equipment", classes: "Class", skills: "SkillProf", feats: "FeatTrait", race: "Race", spell: "Spell",
} as const;
export type AdjustmentCategory = typeof categories[keyof typeof categories];

export function adjustmentCategory(rule: { category?: AdjustmentCategory; placement?: string }) {
  if (!Object.hasOwn(rule, "category")) return rule.placement === "spell" ? categories.spell : undefined;
  if (rule.category === undefined || !Object.values(categories).includes(rule.category))
    throw Error("Unknown adjustment category: " + rule.category + ". Use a value from categories.");
  return rule.category;
}

export function adjustmentTag(placement: "conferred" | "spell" = "spell") {
  return lookup({ conferred: "AdjConfer", spell: "AdjSpell" }, placement, "adjustment placement");
}

export function trackerTags(placement?: "conferred" | "spell") {
  const tag = adjustmentTag(placement);
  return [
    ["tag", { group: "Helper", tag }],
    ...(tag === "AdjSpell" ? [["tag", { group: "OthAdjCat", tag: categories.spell }] as const] : []),
  ] as const;
}
