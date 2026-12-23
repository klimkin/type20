import { type Action, type NativeRecord } from "../adjustment";
import { tag, type CatalogRecord, type Identity } from "../compiler/records";
import {
  type Requirement, requirement, defenses, type Defenses, featSituations, type Familiar, improvedFamiliar,
} from "./traits";
import { clearUnusedTag, stancePrograms, casterWeapon, checkModifiers, dodgeArmor, stackingTag, type ScalingEffect } from "./combat";
import { present, self, stopIf, tagValue } from "../program";
export { replaceBaseAttack, dodgeArmor, conditionalArmor } from "./combat";
import { societyExcluded } from "./creatures";
import { components } from "./components";
import { recordEffects, type Toggle } from "./record-effects";

export function feat(spec: Identity & {
  requirements: readonly Requirement[];
  situations?: readonly { skill: NativeRecord<"skill">; note: string }[];
  toggle?: Toggle; effects?: readonly Action[];
}): CatalogRecord {
  const { programs, tags, fields } = recordEffects(spec, { guards: [stopIf(present(tagValue(self,"Helper","FtDisable")))] });
  return {
    identity: spec, component: "Feat", fields,
    tags: [...(spec.toggle !== undefined ? [tag("Helper","ShowSpec")] : []), ...tags],
    programs: [...programs, ...(spec.situations?.length ? [featSituations(spec.situations)] : []), ...spec.requirements.map(requirement)],
  };
}

export function inheritedTemplate(spec: Identity & {
  page: number; summoning: string; challenge: { fromHD: number; increase: number };
  grants: NonNullable<CatalogRecord["grants"]>; defenses: Defenses; familiar?: Familiar; societyLegal?: boolean;
}): CatalogRecord {
  return {
    identity: spec, component: "Template", uniqueness: "useronce",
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

export function stance(spec: Identity & {
  classId: string; className: string; category: string; categoryName: string; requiresState: string;
  exclusiveGroup: string; conflict: string; durationAbility: string; activation: string;
  display: readonly [string,string];
} & ({ bonus: ScalingEffect } | { dodge: { base: number; everyLevels: number } })): CatalogRecord {
  return {
    identity: spec, component: "CustomSpec", uniqueness: "unique", fields: { actName: spec.activation },
    tags: [
      ...["LvNameApp","SbNameApp"].flatMap(group => [
        tag(group,"AppValue",'Append "field[abValue].value"'), tag(group,"SignAppVal","Sign appended value"),
      ]),
      tag("LvNamePar","IncDurati","Include Duration text"), tag("SpecSource",spec.classId,spec.className),
      tag("abAction","Move","Move","mv"), tag("abCategory",spec.category,spec.categoryName),
      tag("abDuration","Round","Round","rd"), tag("abRange","Personal","Personal","pers"),
      tag("User","Activation"), tag("AbilType","Extra","Extraordinary Ability","Ex"),
    ],
    programs: stancePrograms({ ...spec, bonus: "bonus" in spec ? spec.bonus :
      { ...spec.dodge,apply: amount => [dodgeArmor(amount)] } }),
  };
}

export function equipmentOccupancy(spec: Identity & {
  slot: string; occupiedBy: readonly ("secondary" | "double")[];
}): CatalogRecord {
  const fields = { secondary: "wIs2nd", double: "wIsDouble" };
  return {
    identity: spec, component: "Mechanics",
    programs: [clearUnusedTag("Hero", spec.slot, components.weapons.component, components.naturalWeapons.component,
      spec.occupiedBy.map(f => fields[f]))],
  };
}

const rolls = { attacks: "Attack", saves: "svAll", skills: "AllSkills", initiative: "Initiative" };
export function conferredChecks(spec: Identity & {
  duration: string; amount: number; stacking: string; checks: readonly (keyof typeof rolls)[];
  abilityNote?: string; concentration?: boolean; spellResistance?: boolean;
}): CatalogRecord {
  if (!Number.isSafeInteger(spec.amount) || !spec.amount) throw Error("Expected a signed check modifier");
  return {
    identity: spec, component: "InPlay",
    fields: { pDuration: spec.duration, pMinimum: spec.amount, pMaximum: spec.amount },
    tags: [
      tag("OthAdjCat","Class"), tag("Helper","AdjConfer"),
      ...(spec.concentration || spec.spellResistance ? [tag("Custom", stackingTag(spec.amount, spec.stacking), spec.stacking)] : []),
    ],
    programs: checkModifiers({ ...spec, targets: spec.checks.map(c => rolls[c]) }),
  };
}

export function thrownAttack(spec: Identity & {
  damage: string; damageType: "B" | "P" | "S"; critical: { minimum: number; multiplier: number };
}) {
  return {
    identity: spec, component: "Weapon",
    fields: { wFixRanDam: spec.damage, wIterGap: 0 },
    tags: [
      ...["GearNoSize","FixSizeDmg","NoOutGear","NoSelect","BucklerOK","Proficient","Helper"].map(t => tag("Helper",t)),
      tag("wFtrGroup","Thrown"), tag("wType",spec.damageType), tag("wMaxStrBon",0), tag("wMaxStrPen",0),
      tag("wCritMin",spec.critical.minimum), tag("wCritMult",spec.critical.multiplier), tag("wCategory","RangeThrow"),
    ],
  } as const satisfies CatalogRecord;
}

export function casterLevelManeuvers(spec: Identity & {
  attack: ReturnType<typeof thrownAttack>; maneuvers: readonly string[]; prefix: string;
  calculate?: Parameters<typeof casterWeapon>[4]; maxProjectiles?: number;
}): CatalogRecord {
  return {
    identity: spec, component: "InPlay", fields: { pUsePicks: 1, pUsePicks2: 1 },
    tags: [tag("Helper","AdjSpell"), tag("OthAdjCat","Spell"), tag("Adjust2nd","YourWep"), tag("Adjustment","Attribute")],
    ...casterWeapon(spec.id, spec.attack.identity.id, spec.maneuvers, spec.prefix, spec.calculate, spec.maxProjectiles),
  };
}
