import type { Change, Character } from "./pathfinder";
import type { Hero } from "./expressions";

export type Defense = {
  kind: "light" | "medium" | "heavy" | "shield";
  bonus: number;
  maxDex?: number;
  checkPenalty: number;
  failure: number;
  proficient?: boolean;
  tower?: boolean;
  freeHand?: boolean;
};
export type WeaponProfile = {
  dice: number;
  sides: number;
  critical: number;
  threat?: number;
  damageTypes?: readonly string[];
  groups?: readonly string[];
  grip: "light" | "one" | "two";
  proficient?: boolean;
  category?: "simple" | "martial" | "exotic";
  ranged?: boolean;
  strength?: "none" | "penalty" | "full";
  ammunition?: string;
  enhancement?: number;
};
export type Item = {
  instance: string;
  id: string;
  weight: number;
  quantity?: number;
  location: "equipped" | "stowed" | "dropped" | "consumed";
  defense?: Defense;
  weapon?: WeaponProfile;
  rule?: string;
  permanentFromLevel?: number;
  slot?: string;
  charges?: { maximum: number; cost: number; recovery?: import("./index").Resource["recovery"] };
};
export type Equipment = {
  items: readonly Item[];
  size: "small" | "medium" | "large";
  armorTraining?: number;
  unimpeded?: boolean;
  slots?: Readonly<Record<string, number>>;
};

export function equipped(item: Item) {
  return item.location === "equipped" && (item.quantity ?? 1) > 0;
}

export function withProficiencies(equipment: Equipment, training: readonly string[]) {
  const known = new Set(training);
  const items = equipment.items.map(item => {
    const { weapon, defense } = item;
    const specific = known.has(item.id);
    return { ...item,
      ...(weapon && weapon.proficient === undefined &&
        { weapon:{ ...weapon,proficient:specific || !!weapon.category && known.has(weapon.category) } }),
      ...(defense && defense.proficient === undefined &&
        { defense:{ ...defense,proficient:specific || known.has(defense.tower ? "tower" : defense.kind) } }),
    };
  });
  return { ...equipment, items };
}

export function takesCheckPenalty(ability: string | undefined) {
  return ability === "aDEX" || ability === "aSTR";
}

// Core Rulebook, Carrying Capacity, bipedal creatures.
function limit(strength: number) {
  const heavy = [0,10,20,30,40,50,60,70,80,90,100,115,130,150,175,200,230,260,300,350];
  if (strength < 1 || !Number.isSafeInteger(strength)) return 0;
  const steps = Math.max(0, Math.floor((strength - 10) / 10));
  return heavy[strength - 10 * steps]! * 4 ** steps;
}

export function protection(base: Character, equipment: Equipment, hero: Hero, changes: Change[],
  scores: Record<string, number>, modifiers: Record<string, number>) {
  const { items, size, armorTraining = 0 } = equipment;
  const problems: string[] = [];
  const ids = new Set<string>();
  const worn = new Set<string>();
  const slots: Record<string,string[]> = Object.create(null);
  let weight = 0, failure = 0, check = 0, attack = 0, hands = 0, tower = 0;
  let maxDex: number | undefined, capSource = "load";
  const penalties: { id: string; instance: string; amount: number }[] = [];
  let slower: { id: string; instance: string } | undefined;
  let evasion = true;
  const change = (id: string, instance: string, field: string, target: string, amount: number) => {
    if (amount) changes.push({ id, name: id, instance, timing: "Equipment", field, target, amount });
  };
  const cap = (amount: number, instance: string) => {
    if (maxDex === undefined || maxDex > amount) {
      maxDex = amount;
      capSource = instance;
    }
  };
  for (const item of items) {
    const { id, instance, quantity = 1, defense } = item;
    if (!Number.isSafeInteger(quantity) || quantity < 0 || !Number.isFinite(item.weight) || item.weight < 0 ||
      ids.has(instance)) problems.push("Invalid or duplicate item: " + instance);
    ids.add(instance);
    if (item.location !== "dropped" && item.location !== "consumed") weight += quantity * item.weight;
    if (!equipped(item)) continue;
    if (item.slot) {
      const limit = equipment.slots?.[item.slot] ?? (item.slot === "ring" ? 2 : 1);
      const occupants = slots[item.slot] ??= [];
      occupants.push(instance);
      if (!Number.isSafeInteger(limit) || limit < occupants.length) problems.push("No free slot: " + item.slot);
    }
    if (item.weapon) hands += item.weapon.grip === "two" ? 2 : 1;
    if (!defense) continue;
    const { kind, bonus } = defense;
    const shield = kind === "shield";
    const slot = shield ? "shield" : "armor";
    if (worn.has(slot)) problems.push("Already wearing " + slot);
    worn.add(slot);
    if (shield && !defense.freeHand) hands++;
    const training = shield ? 0 : armorTraining;
    const penalty = Math.min(0, defense.checkPenalty + training);
    if (defense.maxDex !== undefined) cap(defense.maxDex + training, instance);
    if (kind === "medium" || kind === "heavy") {
      evasion = false;
      if (training < (kind === "medium" ? 1 : 2)) slower = item;
    }
    check += penalty;
    if (penalty) penalties.push({ id, instance, amount: penalty });
    failure += defense.failure;
    if (shield && defense.tower) {
      tower -= 2;
      change(id,instance,"Penalty","weaponAttack",-2);
    }
    if (!defense.proficient) {
      attack += penalty;
      change(id, instance, "Penalty", "Attack", penalty);
      change(id, instance, "Penalty", "Initiative", penalty);
    }
    const field = shield ? "tACShield" : "tACArmor";
    const ac = hero.bonuses.ArmorClass ??= {};
    ac[field] = Math.max(ac[field] ?? 0, bonus);
    change(id, instance, field, "ArmorClass", bonus);
  }
  if (hands > 2) problems.push("Not enough hands");
  const sizeBonus = { small: 1, medium: 0, large: -1 }[size];
  const capacity = limit(scores.aSTR!) * ({ small: 0.75, medium: 1, large: 2 }[size]);
  const load = base.scores?.aSTR === undefined ? "unknown" : weight > capacity ? "overloaded"
    : weight > Math.floor(capacity * 2 / 3) ? "heavy" : weight > Math.floor(capacity / 3) ? "medium" : "light";
  if (load === "unknown" || load === "overloaded") problems.push("Load is " + load);
  if (load !== "light") evasion = false;
  if (load === "medium" || load === "heavy") {
    slower ??= { id: "Encumbrance", instance: "load" };
    const loadPenalty = load === "medium" ? -3 : -6;
    if (loadPenalty < check) {
      check = loadPenalty;
      penalties.splice(0, penalties.length, { id: "Encumbrance", instance: "load", amount: check });
    }
    cap(load === "medium" ? 3 : 1, "load");
  }
  const dex = modifiers.aDEX!;
  const lost = Math.min(dex, maxDex ?? dex) - dex;
  const speed = hero.sheet.tSpeed!;
  const reduction = slower && !equipment.unimpeded ? Math.ceil(speed * 2 / 15) * 5 - speed : 0;
  change("Size", "size", "Bonus", "ArmorClass", sizeBonus);
  change("Size", "size", "Bonus", "Attack", sizeBonus);
  change("Maximum Dexterity", capSource, "Penalty", "dexCap", lost);
  if (slower) change(slower.id, slower.instance, "Penalty", "Speed", reduction);
  hero.sheet.ArmorClass! += sizeBonus;
  hero.sheet.Attack! += attack + sizeBonus;
  hero.sheet.Speed! += reduction;
  // Record the group once, even if all affected skills are imported.
  for (const source of penalties) change(source.id, source.instance, "Penalty", "ArmorCheckPenalty", source.amount);
  for (const [id, skill] of Object.entries(base.skills ?? {}))
    if (takesCheckPenalty(skill.ability)) hero.sheet[id]! += check;
  return { weight, load, slots, ...(load !== "unknown" && { capacity }), checkPenalty: check, attackPenalty: attack + tower,
    initiativePenalty:attack,
    failure, hands, sizeBonus, ...(maxDex !== undefined && { maxDex, capSource }), lost, evasion, problems };
}
