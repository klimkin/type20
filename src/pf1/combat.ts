import { node, type Node, type PlainAddition, type Against, type Data } from "../adjustment/nodes";
import { checkMagnitude } from "./modifiers";
import { armorClassId, dodgeField, signedFields } from "./bonus-fields";
import { integerInRange, checkShape, describeInput } from "../compiler/identity";
import { signedInteger } from "./validation";
import type { dodgeBonus } from "./adjustments";
import { grantStages } from "./timing";
import { baseAttackValue } from "./macros";
import {
  absent, assignTag, child, collectTags, concentrate, declare, decrease, divide, each, extraDamage,
  fieldTest, find, floor, focus, forEachPick, format, giveTags, grouped, gt, hero, heroValue, increase, limit, local,
  lt, matchAll, matchAny, modify, numberField, on, present, removeTag, repeatWhile, selection, set, signed,
  situational, stop, stopIf, subtract, sum, tableText, tagged, tagCount, tagValue, textField, validate, when, without,
  type Effect, type Effects, type Field, type Numeric, type Program, type Target,
} from "../program";
import { disabled } from "./traits";
import { abilityId, type AbilityScore, type CheckBonus, type ConferredTarget } from "./checks";

type Progression = Readonly<{ base: number; everyLevels: number }>;
export function scaling(spec: Progression) {
  checkShape(spec, { base: "value", everyLevels: "value" }, "Level scaling");
  const { base, everyLevels } = spec;
  if (!Number.isSafeInteger(base)) throw Error("Invalid base bonus, received " + describeInput(base));
  if (!integerInRange(everyLevels, 1)) throw Error("Invalid level interval for everyLevels, received " + describeInput(everyLevels));
  return node({ kind: "classScaling", base, everyLevels });
}
type Dodge = PlainAddition<Data<typeof dodgeBonus>, number | Data<ReturnType<typeof scaling>>>;
export type StanceBonus = Node<Dodge | Against<Dodge>>;

export function stanceAmount(bonus: Data<StanceBonus>, rule: { id: string; name: string }) {
  if (!bonus || typeof bonus !== "object" || "apply" in bonus) throw Error("Use add(dodgeBonus, amount) or against for a situational bonus");
  const effect = bonus.kind === "situational" ? bonus.contribution : bonus;
  if (effect?.kind !== "add" || effect.stat?.field !== dodgeField) throw Error("Expected a dodge bonus to AC");
  if (typeof effect.amount === "number") return signedInteger(effect.amount, "dodge bonus", rule);
  if (effect.amount?.kind !== "classScaling")
    throw Error("A dodge bonus here requires a fixed amount or scaling");
  return effect.amount;
}

function stanceEffect(bonus: Data<StanceBonus>, value: Numeric): Effects {
  return [bonus.kind === "situational" ? conditionalArmor(value, bonus.description + bonus.situation) : dodgeArmor(value)];
}

export const stanceLevel = numberField("xTotalLev");

export function stancePrograms(spec: {
  bonus: Data<StanceBonus>; amount: ReturnType<typeof stanceAmount>; duration: Numeric | undefined;
  display: readonly [string,string];
}) {
  const { bonus,amount,display } = spec;
  const conflict = "Only one Stance rage power may be active at a time!";
  const inactive = absent(numberField("abilActive"));
  const value = numberField("abValue");
  return [
    on("scaling",[
      increase(value, typeof amount === "number" ? amount : sum(floor(divide(stanceLevel,amount.everyLevels)),amount.base)),
    ]),
    on("summary",[set(textField("abSumm"),format(display[0],signed(value),display[1]))]),
    on("attributes",[
      ...(spec.duration === undefined ? [] : [increase(numberField("abDuration"),spec.duration)]),
      disabled,stopIf(absent(tagValue(hero,"Hero","Raging"))),stopIf(inactive),...stanceEffect(bonus,value),
    ]),
    ...(spec.duration === undefined ? [
      on("activation",[stopIf(inactive),assignTag(hero,"Hero","RageStance")]),
      validate(conflict,[lt(tagCount(hero,"Hero","RageStance"),2),inactive],{ priority: 5000,summary: conflict }),
    ] : []),
  ];
}

const dodgeArmor = (amount: Numeric) => increase(numberField(dodgeField,find(armorClassId)),amount);

// Armor Class has one total, so a bonus against some attacks only is listed as a situational note.
const conditionalArmor = (amount: Numeric,condition: string) =>
  situational(find("ArmorClass"),format(signed(amount)," "+condition),textField("thingname"));

export function clearUnusedTag(group: string,flag: string,component: string,exclude: string,fields: readonly string[]) {
  if (!fields.length) throw Error("Missing occupancy fields");
  const criteria = matchAll(without("component",exclude),grouped(matchAny(...fields.map(f => fieldTest(f,present)))));
  return on("occupancy",[
    stopIf(absent(tagValue(hero,group,flag))),
    forEachPick(component,[stop],criteria),
    removeTag(hero,group,flag),
  ],{ index: 1 });
}

// Hero Lab has no bonus types on some totals, such as concentration. Each point a bonus adds leaves a tag
// beside the total, so another bonus of that type adds only the points above it. Penalties work the same way.
const highestOnly = (owner: Target,total: Field<number>,amount: Numeric,type: string,change: 1 | -1) =>
  repeatWhile(gt(amount,tagCount(owner,"Custom",type)),[
    assignTag(owner,"Custom",type),(change > 0 ? increase : decrease)(total,1),
  ]);
const inactive = stopIf(absent(numberField("pIsOn")));
const adjustment = numberField("pAdjust");

function checkTargets(targets: readonly ConferredTarget[]) {
  const picks = new Set<string>(), scores = new Set<AbilityScore>();
  let concentration = false, resistance = false, allAbilities = false;
  for (const target of targets) {
    if (!target || typeof target !== "object") throw Error("Expected a conferred check target, received " + describeInput(target));
    if ("picks" in target) {
      if (target.apply || !target.picks.length) throw Error("Expected a check with fixed picks");
      for (const id of target.picks) picks.add(id);
      continue;
    }
    switch (target.kind) {
      case "concentration": concentration = true; break;
      case "overcomeSpellResistance": resistance = true; break;
      case "abilities": allAbilities = true; break;
      case "ability": scores.add(target.score); break;
      default: throw Error("Unknown conferred check target, received " + describeInput(target));
    }
  }
  if (picks.has("svAll")) for (const id of ["svFort","svRef","svWill"]) picks.delete(id);
  return { picks, scores, allAbilities, concentration, resistance };
}

export function checkModifiers(bonus: CheckBonus, targets: readonly ConferredTarget[]) {
  if (typeof bonus !== "number") {
    checkShape<typeof bonus & { consumable?: () => unknown; persistent?: () => unknown }>(bonus,
      { amount: "value", type: "string", consumable: "function?", persistent: "function?" }, "Conferred bonus");
    if (bonus.type !== "luck" && bonus.type !== "morale")
      throw Error(`Conferred checks support plain numbers, luck and morale, received ${String(bonus.type)}`);
  }
  const amount = typeof bonus === "number" ? bonus : bonus.amount;
  const fields = typeof bonus === "number" ? undefined : signedFields[bonus.type];
  checkMagnitude(amount);
  if (!targets.length) throw Error("Expected at least one conferred check target");
  const { picks, scores, allAbilities, concentration, resistance } = checkTargets(targets);
  const positive = amount > 0;
  const kind = positive ? "bonus" : "penalty";
  const field = fields?.[kind];
  const stackingTag = field && "t20"+field;
  const value = local(kind);
  const start = [disabled,inactive,declare(value),set(value,adjustment)];
  const applyTotal = (owner: Target, total: Field<number>) => stackingTag
    ? highestOnly(owner,total,positive ? value : subtract(0,value),stackingTag,positive ? 1 : -1)
    : increase(total,value);
  const rules: Program[] = [];
  if (resistance) rules.push(on("resistanceChecks",[
    ...start,forEachPick("Spellcast",[applyTotal(each,numberField("cOverSplRs",each))]),
  ],{ index: 2 }));
  const effects: Effect[] = Array.from(picks,id => field
    ? modify(kind,field,child(id),value) : increase(numberField("Bonus",child(id)),value));
  if (concentration) effects.push(applyTotal(hero,heroValue("tConcCheck")));
  if (allAbilities || scores.size) {
    const magnitude = local("amount"), note = local("sText","string");
    const annotate = (target: Target) => situational(target,note,textField("thingname"));
    if (!positive) effects.push(declare(magnitude));
    effects.push(declare(note));
    if (!positive) effects.push(set(magnitude,subtract(0,value)));
    effects.push(set(note,format(positive ? "+" : "-",positive ? value : magnitude,
      `${fields ? " " + fields.label.toLowerCase() : ""}${positive ? "" : " penalty"} to ability checks`)));
    if (allAbilities) effects.push(forEachPick("BaseAttr",[annotate(each)]));
    else for (const score of scores) effects.push(annotate(find(abilityId(score))));
  }
  if (effects.length) rules.push(on("checkModifiers",[...start,...effects]));
  return { amount, programs: rules, stacking: fields?.label ?? "Untyped", stackingTag: concentration || resistance ? stackingTag : undefined };
}

const replaceBaseAttack = (level: Numeric) =>
  subtract(level,numberField("tManSize",child("Maneuver")),baseAttackValue);

export function casterWeapon(id: string,weapon: string,maneuvers: readonly string[],prefix: string,
  maxProjectiles?: number) {
  if (maxProjectiles !== undefined && !integerInRange(maxProjectiles, 1))
    throw Error("Invalid projectile limit for maxProjectiles, received " + describeInput(maxProjectiles));
  const attribute = selection("pChosen"), source = selection("pChosen2");
  const useWeapon = concentrate(child(weapon));
  const level = local("cl"), modifier = local("modifier");
  const projectiles = maxProjectiles === undefined ? level : limit("minimum",level,maxProjectiles);
  const programs = [
    on("combat",[
      inactive,declare(level),set(level,adjustment),
      when(present(attribute.selected),[collectTags(attribute.chosen,"RanAttOver"),collectTags(attribute.chosen,"CMBOver")]),
      useWeapon,giveTags(focus,"RanAttOver"),set(numberField("wSizeMod",focus),0),
      extraDamage(focus,format(" x ",projectiles),""),
      ...maneuvers.map(m => assignTag(child(m),"DescInfo",id)),
      declare(modifier),set(modifier,replaceBaseAttack(level)),
      forEachPick("ManType",[
        giveTags(each,"CMBOver"),set(textField("livename",each),format(prefix,textField("name",each))),
        when(gt(modifier,0),[modify("bonus","cmbBonus",each,modifier)],[modify("penalty","cmbPenalty",each,modifier)]),
      ],tagged("DescInfo",id)),
    ]),
    on("damageSummary",[
      inactive,stopIf(absent(source.selected)),useWeapon,removeTag(focus,"wType"),
      collectTags(source.chosen,"wType"),giveTags(focus,"wType"),
      set(textField("wFixRanDam",focus),tableText(source.chosen,"wDamNoATbl",0)),
    ]),
  ];
  const condition = { stage: grantStages.activated,test: fieldTest("pIsOn",present) };
  return { programs,grants: [{ id: weapon,condition }] };
}
