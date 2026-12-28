import { each,macroField,macroValue,numberField,type Numeric,type Target,type Text } from "./expressions";
import { thingId } from "../compiler/identity";
import { increase, macro } from "../compiler/effects";
import type { PickRef } from "../adjustment/nodes";
import { lookup, signedInteger } from "./validation";
import { bonusFields, dodgeField, restrictedBonusFields, requireBonusOwner } from "./bonus-fields";

// Only these numeric reads are available to ordinary rule expressions.
// A missing stage means the expression needs no scheduling delay.
export const valueMacros = {
  BAB: { argument: "none", step: "afterLevels" },
  totallevelcount: { argument: "none", step: "afterLevels" },
  levelcount: { argument: "class", step: "afterLevels" },
  attrmod: { argument: "attribute", step: "scoresReady" },
  attrvalue: { argument: "attribute", step: "scoresReady" },
  skillranks: { argument: "skill", step: "afterAttributes" },
  // Pathfinder forwards HasAbility at Final/900000000, after all bonus deadlines.
  hasability: { argument: "ability", step: "presentation" },
  hasfeat: { argument: "feat", step: undefined },
  hasrace: { argument: "race", step: undefined },
  hastype: { argument: "creature type", step: undefined },
} as const;
export type ValueMacro = keyof typeof valueMacros;

const bonusMacros = {
  enhancement: "enhancementbonus", competence: "competencebonus",
};
const programBonusFields = {
  resistance: restrictedBonusFields.resistance[1], morale: bonusFields.morale, insight: bonusFields.insight, luck: bonusFields.luck,
};
const modifierMacros = { bonus: "applybonus", penalty: "applypenalty" };
export type Bonus = keyof typeof bonusMacros | keyof typeof programBonusFields | "dodge";

// Native bonus macros can bypass the ordinary adjustment expression compiler.
const modifierAmount = (value: Numeric) => typeof value === "number" ? signedInteger(value, "modifier") : value;
export function bonus(kind: Bonus,p: Target,amount: Numeric) {
  if (!p?.target) throw Error("Expected a target for the program bonus");
  requireBonusOwner(kind, p.childId);
  const value = modifierAmount(amount);
  if (kind === "enhancement" || kind === "competence") return macro(bonusMacros[kind],[p,{number:value}]);
  if (kind === "dodge") return increase(numberField(dodgeField,p),value);
  return modify("bonus",lookup(programBonusFields,kind,"bonus"),p,value);
}
export const modify = (kind: keyof typeof modifierMacros,field: string,p: Target,amount: Numeric,compact = false) =>
  macro(lookup(modifierMacros,kind,"modifier"),[{symbol:field},p,{number:modifierAmount(amount)}],compact);
export const situational = (p: Target,note: Text,source: Text) =>
  macro("situational",[p === each ? {symbol:"each"} : p,{text:note},{text:source}]);
export const extraDamage = (p: Target,amount: Text,kind: Text) => macro("extradamage",[p,{text:amount},{text:kind}]);
export const spellResistance = (amount: Numeric) => macro("applysr",[{number:amount}]);
export const damageReduction = (id: string,amount: Numeric) => macro("applydr",[{symbol:id},{number:amount}]);
export const applyValue = (id: string,amount: Numeric) => macro("applyvalue",[{symbol:id},{number:amount}]);
export const note = (kind: "situational" | "extradamage",p: Target,label: Text,source: Text) =>
  macro(kind,[p,{text:label},{text:source}],true);
export const totalLevels = macroValue("totallevelcount");
export const baseAttackValue = macroValue("BAB");
export const innateRanks = (id: string) => macroField("skillinnate",id);
export const abilityValue = (id: string) => macroField("value",id);

// These Pathfinder macros resolve through childfound. A missing pick is
// optional, and the macro accepts only a fixed ID, never a chosen pick.
export function nativeField(target: PickRef, field: string) {
  if (target.kind !== "fixed") return;
  const id = thingId(target.id);
  if (field === "Bonus" && (target.type === "skill" || target.type === "skills"))
    return macroField("skillbonus", id);
  if (field === "abDC" && target.type === "ability") return macroField("dc", id);
  if (field === "abValue2" && target.type === "condition") return macroField("value2", id);
}
