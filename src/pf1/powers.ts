import { checkShape, ruleLabel, withRuleContext } from "../compiler/identity";
import { amountReads, schedule } from "./dependencies";
import { Analysis, describeAmount } from "./analysis";
import type { Amount } from "../adjustment";
import { tag, type CatalogRecord, type NamedRef } from "../compiler/records";
import {
  defenses, type Defenses, type Familiar, improvedFamiliar,
} from "./traits";
import { clearUnusedTag, stanceAmount, stanceLevel, stancePrograms, casterWeapon, checkModifiers, type StanceBonus } from "./combat";
import type { CheckBonus, ConferredTarget } from "./checks";
import { Context } from "./adjustment-entries";
export { replaceBaseAttack, scaling } from "./combat";
import { societyExcluded } from "./creatures";
import { damageTag, maneuverId, type CombatManeuver, type DamageType } from "./combat-terms";
import { quantity, recordHeader, type NamedChoice, type Identity, lookup, namedId } from "./validation";
import { weaponDamage } from "./natural-attacks";
import { components } from "./components";

export function inheritedTemplate(spec: Identity<"template"> & {
  page: number; summoning: string; challenge: { fromHD: number; increase: number };
  grants: NonNullable<CatalogRecord["grants"]>; defenses: Defenses; familiar?: Familiar; societyLegal?: boolean;
}): CatalogRecord<"Template"> {
  const header = recordHeader("Template", spec, {
    page: "value", summoning: "string", challenge: "value", grants: "array", defenses: "value", familiar: "value?",
    societyLegal: "boolean?",
  });
  checkShape(spec.challenge, { fromHD: "value", increase: "value" }, ruleLabel(spec.id, spec.name) + " challenge");
  quantity(spec.page, "page", spec);
  quantity(spec.challenge.fromHD, "challenge threshold", spec, 1);
  quantity(spec.challenge.increase, "challenge increase", spec);
  return {
    ...header,
    uniqueness: "useronce",
    fields: { tmInfSumm: spec.summoning, srcPageNum: spec.page },
    tables: { tmCRArray: { [spec.challenge.fromHD]: spec.challenge.increase } },
    tags: [
      ...(spec.societyLegal === false ? [societyExcluded] : []),
      tag("Hero","HasSumTem","Character Has Summon Template"), tag("TemplHelp","Inherited","Inherited"),
      tag("ClVaryName","Prepend","Prepend"),
    ],
    grants: spec.grants, programs: [defenses(spec.defenses), ...(spec.familiar ? improvedFamiliar(spec.familiar) : [])],
  };
}

type StanceCategory = {
  id: string; name: string; requiresState: string; exclusiveGroup: string;
};

export const ragePower: StanceCategory = {
  id: "BbnRagePow", name: "Barbarian Rage Power", requiresState: "Raging", exclusiveGroup: "RageStance",
};

export function stance(spec: Identity<"classAbility"> & {
  class: NamedRef<"class">; category: StanceCategory;
  conflict: string; duration: Amount; toggle: string;
  display: readonly [string,string];
  bonus: StanceBonus;
}): CatalogRecord<"CustomSpec"> {
  const header = recordHeader("CustomSpec", spec, {
    class: "value", category: "value", conflict: "string", duration: "value", toggle: "string", display: "array", bonus: "value",
  });
  const label = ruleLabel(spec.id, spec.name);
  if (spec.class?.recordType !== "class") throw Error(label + " — Expected a class reference");
  if (!spec.category?.id || !spec.category.requiresState || !spec.category.exclusiveGroup)
    throw Error(label + " — Expected a stance category such as ragePower");
  checkShape(spec.category, { id: "string", name: "string", requiresState: "string", exclusiveGroup: "string" }, label + " category");
  if (typeof spec.toggle !== "string" || !spec.toggle.trim()) throw Error(label + " — Expected a toggle label");
  if (typeof spec.duration === "number") quantity(spec.duration, "stance duration", spec, 1);
  schedule("abilityValue", withRuleContext(label, () => amountReads(spec.duration)), label);
  const analysis = new Analysis(spec.id, spec.name);
  analysis.details.push("Duration reads " + describeAmount(spec.duration), "Requires " + spec.category.requiresState + " and activation");
  const context = new Context([], spec.id);
  context.sourceLevel = stanceLevel;
  const mode = spec.bonus.kind === "situational" ? "note vs. " + spec.bonus.situation : "applied";
  const amount = stanceAmount(spec.bonus, spec);
  analysis.details.push("Dodge to AC (" + mode + "), " + describeAmount(amount));
  return {
    ...header,
    analysis, uniqueness: "unique", fields: { actName: spec.toggle },
    tags: [
      ...["LvNameApp","SbNameApp"].flatMap(group => [
        tag(group,"AppValue",'Append "field[abValue].value"'), tag(group,"SignAppVal","Sign appended value"),
      ]),
      tag("LvNamePar","IncDurati","Include Duration text"), tag("SpecSource",spec.class.id,spec.class.name),
      tag("abAction","Move","Move","mv"), tag("abCategory",spec.category.id,spec.category.name),
      tag("abDuration","Round","Round","rd"), tag("abRange","Personal","Personal","pers"),
      tag("User","Activation"), tag("AbilType","Extra","Extraordinary Ability","Ex"),
    ],
    programs: stancePrograms({
      ...spec, amount, requiresState: spec.category.requiresState, exclusiveGroup: spec.category.exclusiveGroup,
      duration: context.number(spec.duration),
    }),
  };
}

const occupancySlots = { offHand: "EquipOff" } as const;
export function equipmentOccupancy(spec: Identity<"mechanics"> & {
  slot: NamedChoice<typeof occupancySlots>; occupiedBy: readonly ("secondary" | "double")[];
}): CatalogRecord<"Mechanics"> {
  const header = recordHeader("Mechanics", spec, { slot: "value", occupiedBy: "array" });
  const slot = namedId(occupancySlots, spec.slot, "equipment slot", spec);
  const fields = { secondary: "wIs2nd", double: "wIsDouble" };
  return {
    ...header,
    programs: [clearUnusedTag("Hero", slot, components.weapons.component, components.naturalWeapons.component,
      spec.occupiedBy.map(f => lookup(fields, f, "occupancy condition", spec)))],
  };
}

export function conferredChecks(spec: Identity<"adjustment"> & {
  duration: string; bonus: CheckBonus; targets: readonly ConferredTarget[];
}): CatalogRecord<"InPlay"> {
  const header = recordHeader("InPlay", spec, { duration: "string", bonus: "value", targets: "array" });
  const { amount } = spec.bonus;
  const { programs, stackingTag, stacking } = withRuleContext(ruleLabel(spec.id, spec.name),
    () => checkModifiers(spec.bonus, spec.targets));
  const analysis = new Analysis(spec.id, spec.name);
  analysis.details.push(`${stacking} ${amount} on ` + spec.targets.map(t => "label" in t ? t.label :
    t.kind === "ability" ? t.score + " checks" : t.kind).join(", "));
  if (stackingTag) analysis.details.push("Type20 tracks the highest contribution on untyped totals");
  return {
    ...header, analysis,
    fields: { pDuration: spec.duration, pMinimum: amount, pMaximum: amount },
    tags: [
      tag("OthAdjCat","Class"), tag("Helper","AdjConfer"),
      ...(stackingTag ? [tag("Custom", stackingTag, stacking)] : []),
    ],
    programs,
  };
}

export function thrownAttack(spec: Identity<"weapon"> & {
  damage: string; damageType: DamageType; critical: { minimum: number; multiplier: number };
}) {
  const header = recordHeader("Weapon", spec, { damage: "string", damageType: "string", critical: "value" });
  const label = ruleLabel(spec.id, spec.name);
  const damage = withRuleContext(label, () => weaponDamage(spec.damage));
  if (!spec.critical) throw Error(label + " — Missing critical range");
  checkShape(spec.critical, { minimum: "value", multiplier: "value" }, label + " critical");
  quantity(spec.critical.minimum, "critical minimum", spec, 1, 20);
  quantity(spec.critical.multiplier, "critical multiplier", spec, 2);
  return {
    ...header,
    fields: { wFixRanDam: damage, wIterGap: 0 },
    tags: [
      ...["GearNoSize","FixSizeDmg","NoOutGear","NoSelect","BucklerOK","Proficient","Helper"].map(t => tag("Helper",t)),
      tag("wFtrGroup","Thrown"), tag("wType", damageTag(spec.damageType)), tag("wMaxStrBon",0), tag("wMaxStrPen",0),
      tag("wCritMin",spec.critical.minimum), tag("wCritMult",spec.critical.multiplier), tag("wCategory","RangeThrow"),
    ],
  } as const satisfies CatalogRecord;
}

export function casterLevelManeuvers(spec: Identity<"adjustment"> & {
  attack: ReturnType<typeof thrownAttack>; maneuvers: readonly CombatManeuver[]; prefix: string;
  calculate?: Parameters<typeof casterWeapon>[4]; maxProjectiles?: number;
}): CatalogRecord<"InPlay"> {
  const header = recordHeader("InPlay", spec, {
    attack: "value", maneuvers: "array", prefix: "string", calculate: "function?", maxProjectiles: "value?",
  });
  if (spec.attack?.component !== "Weapon" || !spec.attack.identity)
    throw Error(ruleLabel(spec.id, spec.name) + " — Expected a thrown attack record");
  return {
    ...header,
    validateCatalog(records) {
      const id = spec.attack.identity.id;
      if (!records.some(r => r.component === "Weapon" && r.identity.id === id))
        throw Error(ruleLabel(spec.id, spec.name) + " — Include the thrown attack " + id + " in the same catalog");
    },
    fields: { pUsePicks: 1, pUsePicks2: 1 },
    tags: [tag("Helper","AdjSpell"), tag("OthAdjCat","Spell"), tag("Adjust2nd","YourWep"), tag("Adjustment","Attribute")],
    ...casterWeapon(spec.id, spec.attack.identity.id, spec.maneuvers.map(maneuverId), spec.prefix, spec.calculate, spec.maxProjectiles),
  };
}
