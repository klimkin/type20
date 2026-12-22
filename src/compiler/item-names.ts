import { literal } from "./plan";
import { key } from "./records";
import { slots } from "./item-procedures";

export type AbilityNames = {
  adjectives: Record<string,string>;
  physical: { pair: string; trio: string };
  mental: { pair: string; trio: string };
};
export const value = "field[usrIndex].value";
export const intSkills = "tagis[CalcAttr.aINT]";
export const abilityField = (i: number) => `field[usrChosen${i}]`;
export const skillField = (i: number) => `field[gInnaSkl${i}]`;
const skillName = (i: number) => skillField(i)+".chosen.field[name].text";
export const attributeCount = (tag: string, count = 3) =>
  slots.slice(0,count).map(i => `${abilityField(i)}.chosen.tagis[${tag}]`).join(" + ");

const append = "field[livename].text &=";
function abilityName(names: AbilityNames) {
  const groups = [["Physical", names.physical], ["Mental", names.mental]] as const;
  const condition = (group: string, count: number, i: number) =>
    `${i ? "elseif" : "if"} (${attributeCount("AttribCat."+group,count)} = ${count}) then`;
  const abbr = (i: number) => abilityField(i)+".chosen.field[aAbbr].text";
  const adjectives = Object.entries(names.adjectives);
  if (!adjectives.length) throw Error("Missing ability names");
  return `${groups.map(([group,n],i) => `${condition(group,3,i)}
  ${append} "${literal(n.trio)}"`).join("\n")}
elseif (${abilityField(3)}.ischosen = 0) then
${groups.map(([group,n],i) => `  ${condition(group,2,i)}
    ${append} "${literal(n.pair)} ("
    ${append} ${abbr(1)} & ", "
    ${append} ${abbr(2)} & ")"`).join("\n")}
  elseif (${abilityField(2)}.ischosen = 0) then
    if (${abilityField(1)}.ischosen = 0) then
      ${append} "Nothing"
    else
${adjectives.map(([id,label],i) => `      ${i ? "elseif" : "if"} (${abilityField(1)}.chosen.tagis[IsAttr.${key(id)}] <> 0) then
        ${append} "${literal(label)} "`).join("\n")}
      endif
      ${append} ${abilityField(1)}.chosen.livename
    endif
  else
    ${append} ${abbr(1)} & " and "
    ${append} ${abbr(2)}
  endif
else
  ${append} ${abbr(1)} & ", "
  ${append} ${abbr(2)} & " and "
  ${append} ${abbr(3)}
endif`;
}

function skillsName() {
  return `if (${skillField(1)}.ischosen <> 0) then
  ${append} ${skillName(1)}
else
  ${append} "Nothing"
endif
if (${skillField(3)}.ischosen <> 0) then
  ${append} ", " & ${skillName(2)} & " and " & ${skillName(3)}
else
  if (${skillField(2)}.ischosen <> 0) then
    ${append} " and " & ${skillName(2)}
  endif
endif`;
}

function rankSuffix() {
  return `if (${intSkills} <> 0) then
  if (${value} > 1) then
    ${append} " ("
  endif
${slots.map(i => `  if (${skillField(i)}.ischosen <> 0) then
    ${append} ${i === 1 ? "" : '", " & '}${skillName(i)}
  endif`).join("\n")}
  if (${value} > 1) then
    ${append} ")"
  endif
endif`;
}

export function itemName(procedure: string, names?: AbilityNames) {
  return [
    "call "+key(procedure), names ? abilityName(names) : skillsName(),
    `${append} " +" & ${value}`, "field[shortname].text = field[livename].text",
    ...(names ? [rankSuffix()] : []),
  ].join("\n");
}
