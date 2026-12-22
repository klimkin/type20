import { evaluate, key } from "./records";
import type { ThingPart } from "./document";
import { slots, ordinals, type ItemProcedures } from "./item-procedures";
import { abilityField, attributeCount, intSkills, itemName, skillField, value, type AbilityNames } from "./item-names";

export type BonusItem = {
  checkSlot: string; required: string;
  pricing: { base: number; extra: number; offSlot: number };
  caster: { multiplier: number; divisor?: number; extra: number };
} & (
  | { target: "ability"; initial: number; choices: readonly number[]; naming: AbilityNames }
  | { target: "skill"; min: number; max: number }
);

function amount(spec: BonusItem) {
  if (spec.target === "skill") {
    if (!Number.isInteger(spec.min) || !Number.isInteger(spec.max) || spec.min < 1 || spec.max < spec.min) {
      throw Error("Invalid skill bonus limits");
    }
    return `if (${value} < ${spec.min}) then
  ${value} = ${spec.min}
endif
if (${value} > ${spec.max}) then
  ${value} = ${spec.max}
endif`;
  }
  if (!spec.choices.includes(spec.initial) || new Set(spec.choices).size !== spec.choices.length ||
      spec.choices.some(n => !Number.isInteger(n) || n < 1 || n > 6)) throw Error("Invalid ability bonus menu");
  return `if (${value} = 0) then
  ${value} = ${spec.initial}
endif
if (${attributeCount("IsAttr.aINT")} <> 0) then
  perform assign[CalcAttr.aINT]
else
  perform delete[CalcAttr.aINT]
endif`;
}

function bonuses(ability: boolean) {
  const fields = ability ? abilityField : skillField;
  const bonus = ability ? "enhancement" : "competence";
  const apply = slots.map(i => `  if (${fields(i)}.ischosen <> 0) then
    #${bonus}bonus[${fields(i)}.chosen, ${value}]
  endif`);
  if (ability) apply.push(...slots.map(i => `  if (${skillField(i)}.ischosen <> 0) then
    ${skillField(i)}.chosen.field[skItem].value = herofield[tHitDice].value
  endif`));
  return ["if (field[gIsEquip].value <> 0) then", ...apply, "endif"].join("\n");
}

function price({ target, pricing, caster, checkSlot }: BonusItem) {
  const field = target === "ability" ? abilityField : skillField;
  if (Object.values(pricing).some(n => !Number.isFinite(n) || n < 0)) throw Error("Invalid item pricing");
  if (Object.values(caster).some(n => !Number.isFinite(n)) || (caster.divisor !== undefined && caster.divisor <= 0)) {
    throw Error("Invalid caster level formula");
  }
  const base = caster.divisor ? value+" / "+caster.divisor : value;
  return `field[iCL].value = ${base} * ${caster.multiplier}
var bc as number
bc = ${value} * ${value} * ${pricing.base}
field[gCost].value = bc
var offslot as number
${slots.map(i => `if (${field(i)}.ischosen <> 0) then
${i > 1 ? `  field[gCost].value += bc * ${pricing.extra}
  field[iCL].value += ${caster.extra}
` : ""}  perform ${field(i)}.chosen.setfocus
  call ${key(checkSlot)}
  if (offslot <> 0) then
    field[gCost].value += bc * ${pricing.offSlot}
    field[abValue].value ${i === 1 ? "=" : "+="} ${2 ** (i-1)}
  endif
endif`).join("\n")}`;
}

function validate(index: number, message: string, ...conditions: string[]): ThingPart {
  return ["evalrule", { phase: "Validation", ...(index > 1 && { index }), message },
    conditions.map(c => `validif (${c})`).join("\n")];
}

function unique(target: "ability" | "skill") {
  const ability = target === "ability";
  const field = ability ? abilityField : skillField;
  const name = (i: number) => field(i)+".chosen.field["+(ability ? "aAbbr" : "name")+"].text";
  const blank = (i: number) => field(i)+".ischosen = 0";
  return ([[1,2],[1,3],[2,3]] as const).map(([first,second],i) => {
    const message = `${ordinals[second-1]} ${target} should be different from ${ordinals[first-1]} one`;
    const order = ability || i !== 0 ? [first,second] : [second,first];
    return validate((ability ? 3 : 9)+i, message,
      ...(ability ? [blank(second)] : order.map(blank)),
      `compare(${order.map(name).join(",")}) <> 0`);
  });
}

function validations(spec: BonusItem) {
  const chooseSlot = validate(2,"Choose item slot","field[usrChosen4].ischosen <> 0");
  const skills = unique("skill");
  if (spec.target === "skill") {
    return [...skills.slice(1), chooseSlot, validate(6,spec.required,skillField(1)+".ischosen <> 0"), skills[0]!];
  }
  return [
    chooseSlot, ...unique("ability"),
    ...slots.map(i => validate(5+i, `Choose ${ordinals[i-1]} skill to add ranks to`,
      intSkills+" = 0", value+" < "+(2*i), skillField(i)+".ischosen <> 0")),
    ...skills, validate(1,spec.required,abilityField(1)+".ischosen <> 0"),
  ];
}

export function itemScripts(spec: BonusItem, ids: ItemProcedures): ThingPart[] {
  const ability = spec.target === "ability";
  return [
    evaluate({ phase: "Render", priority: 150000, index: 3 }, itemName(ids.name, ability ? spec.naming : undefined)),
    evaluate({ phase: "PostLevel", index: 2 }, ["trustme", amount(spec), bonuses(ability), price(spec)].join("\n")),
    evaluate({ phase: "First" }, `if (field[usrChosen4].ischosen <> 0) then
  var slot as string
  slot = field[usrChosen4].chosen.idstring
  slot = "Hero." & right(slot, length(slot)-2)
  perform assignstr[slot]
endif`),
    evaluate({ phase: "PreLevel", index: 4 }, "call "+key(ids.weight)),
    ...validations(spec),
  ];
}
