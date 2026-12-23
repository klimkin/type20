import { grantStages } from "./timing";
import {
  absent, assignTag, attributeBonus, child, collectTags, concentrate, declare, decrease, divide, each, extraDamage,
  fieldTest, find, floor, focus, forEachPick, format, giveTags, grouped, gt, hero, heroValue, increase, limit, local,
  lt, matchAll, matchAny, modify, numberField, on, present, removeTag, repeatWhile, selection, set, signed,
  situational, stopIf, subtract, sum, tableText, tagged, tagCount, tagValue, textField, validate, when, without,
  type Effects, type Field, type Numeric, type Program, type Target,
} from "../program";
import { disabled } from "./traits";

export type ScalingEffect = {
  base: number; everyLevels: number; apply: (amount: Numeric) => Effects;
};
export function stancePrograms(spec: {
  bonus: ScalingEffect; durationAbility: string; requiresState: string; exclusiveGroup: string;
  conflict: string; display: readonly [string,string];
}) {
  const { bonus,exclusiveGroup,conflict,display } = spec;
  if (!Number.isInteger(bonus.everyLevels) || bonus.everyLevels < 1) throw Error("Invalid level interval");
  const inactive = absent(numberField("abilActive"));
  const value = numberField("abValue");
  return [
    on("scaling",[
      increase(value,sum(floor(divide(numberField("xTotalLev"),bonus.everyLevels)),bonus.base)),
      increase(numberField("abDuration"),attributeBonus(spec.durationAbility)),
    ]),
    on("summary",[set(textField("abSumm"),format(display[0],signed(value),display[1]))]),
    on("attributes",[disabled,stopIf(absent(tagValue(hero,"Hero",spec.requiresState))),stopIf(inactive),...bonus.apply(value)]),
    on("activation",[stopIf(inactive),assignTag(hero,"Hero",exclusiveGroup)]),
    validate(conflict,[lt(tagCount(hero,"Hero",exclusiveGroup),2),inactive],{ priority: 5000,summary: conflict }),
  ];
}

export const dodgeArmor = (amount: Numeric) => increase(numberField("tACDodge",find("ArmorClass")),amount);

// Armor Class has one total, so a bonus against some attacks only is listed as a situational note.
export const conditionalArmor = (amount: Numeric,condition: string) =>
  situational(find("ArmorClass"),format(signed(amount)," "+condition),textField("thingname"));

export function clearUnusedTag(group: string,flag: string,component: string,exclude: string,fields: readonly string[]) {
  if (!fields.length) throw Error("Missing occupancy fields");
  const held = local("held");
  const criteria = matchAll(without("component",exclude),grouped(matchAny(...fields.map(f => fieldTest(f,present)))));
  return on("occupancy",[
    stopIf(absent(tagValue(hero,group,flag))),declare(held),set(held,0),
    forEachPick(component,[increase(held,1)],criteria),
    when(absent(held),[removeTag(hero,group,flag)]),
  ],{ index: 1 });
}

// Hero Lab has no bonus types on some totals, such as concentration. Each point a bonus adds leaves a tag
// beside the total, so another bonus of that type adds only the points above it. Penalties work the same way.
export const highestOnly = (owner: Target,total: Field<number>,amount: Numeric,type: string,change: 1 | -1) =>
  repeatWhile(gt(amount,tagCount(owner,"Custom",type)),[
    assignTag(owner,"Custom",type),(change > 0 ? increase : decrease)(total,1),
  ]);
export const stackingTag = (amount: number,stacking: string) => "t20"+(amount > 0 ? "Bon" : "Pen")+stacking;

const inactive = stopIf(absent(numberField("pIsOn")));
const adjustment = numberField("pAdjust");
export function checkModifiers(spec: {
  amount: number; stacking: string; targets: readonly string[];
  concentration?: boolean; spellResistance?: boolean; abilityNote?: string;
}) {
  const positive = spec.amount > 0;
  const kind = positive ? "bonus" : "penalty";
  const field = (positive ? "Bon" : "Pen")+spec.stacking;
  const value = local(kind), magnitude = local("amount"), note = local("sText","string");
  const start = [disabled,inactive,declare(value),set(value,adjustment)];
  const highest = (owner: Target,total: Field<number>) =>
    highestOnly(owner,total,positive ? value : subtract(0,value),stackingTag(spec.amount,spec.stacking),positive ? 1 : -1);
  const rules: Program[] = [];
  if (spec.spellResistance) rules.push(on("resistanceChecks",[
    ...start,forEachPick("Spellcast",[highest(each,numberField("cOverSplRs",each))]),
  ],{ index: 2 }));
  rules.push(on("checks",[
    ...start,...spec.targets.map(id => modify(kind,field,child(id),value)),
    ...(spec.concentration ? [highest(hero,heroValue("tConcCheck"))] : []),
    ...(spec.abilityNote ? [
      ...(positive ? [] : [declare(magnitude)]),declare(note),
      ...(positive ? [] : [set(magnitude,subtract(0,value))]),
      set(note,format(positive ? "+" : "-",positive ? value : magnitude," "+spec.abilityNote)),
      forEachPick("BaseAttr",[situational(each,note,textField("thingname"))]),
    ] : []),
  ]));
  return rules;
}

export const replaceBaseAttack = (level: Numeric) =>
  subtract(level,numberField("tManSize",child("Maneuver")),numberField("tAtkBase",child("Attack")));

export function casterWeapon(id: string,weapon: string,maneuvers: readonly string[],prefix: string,
  calculate: (level: Numeric) => Numeric = replaceBaseAttack,maxProjectiles?: number) {
  if (maxProjectiles !== undefined && (!Number.isSafeInteger(maxProjectiles) || maxProjectiles < 1))
    throw Error("Invalid projectile limit");
  const attribute = selection("pChosen"), source = selection("pChosen2");
  const useWeapon = concentrate(child(weapon));
  const level = local("cl"), modifier = local("modifier");
  const programs = [
    on("combat",[
      inactive,declare(level),set(level,adjustment),
      when(present(attribute.selected),[collectTags(attribute.chosen,"RanAttOver"),collectTags(attribute.chosen,"CMBOver")]),
      useWeapon,giveTags(focus,"RanAttOver"),set(numberField("wSizeMod",focus),0),
      extraDamage(focus,format(" x ",maxProjectiles === undefined ? level : limit("minimum",level,maxProjectiles)),""),
      ...maneuvers.map(m => assignTag(child(m),"DescInfo",id)),
      declare(modifier),set(modifier,calculate(level)),
      forEachPick("ManType",[
        giveTags(each,"CMBOver"),set(textField("livename",each),format(prefix,textField("name",each))),
        when(gt(modifier,0),[modify("bonus","cmbBonus",each,modifier)],[modify("penalty","cmbPenalty",each,modifier)]),
      ],tagged("DescInfo",id)),
    ]),
    on("damage",[
      inactive,stopIf(absent(source.selected)),useWeapon,removeTag(focus,"wType"),
      collectTags(source.chosen,"wType"),giveTags(focus,"wType"),
      set(textField("wFixRanDam",focus),tableText(source.chosen,"wDamNoATbl",0)),
    ]),
  ];
  const condition = { stage: grantStages.activated,test: fieldTest("pIsOn",present) };
  return { programs,grants: [{ id: weapon,condition }] };
}
