import { each,macroField,macroValue,type Numeric,type Target,type Text } from "../compiler/expressions";
import { thingId } from "../compiler/identity";
import { macro } from "../compiler/effects";
import type { PickRef } from "../adjustment";
import { lookup, signedInteger } from "./validation";

const bonusMacros = {
  enhancement: "enhancementbonus", competence: "competencebonus", resistance: "resistancebonus",
  morale: "moralebonus", insight: "insightbonus", dodge: "dodgebonus", luck: "luckbonus",
};
const modifierMacros = { bonus: "applybonus", penalty: "applypenalty" };
export type Bonus = keyof typeof bonusMacros;

// Native bonus macros can bypass the ordinary adjustment expression compiler.
const modifierAmount = (value: Numeric) => typeof value === "number" ? signedInteger(value, "modifier") : value;
export const bonus = (kind: Bonus,p: Target,amount: Numeric) =>
  macro(lookup(bonusMacros,kind,"bonus"),[p,{number:modifierAmount(amount)}]);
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
