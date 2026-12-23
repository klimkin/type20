import { each,macroField,macroValue,type Numeric,type Target,type Text } from "../compiler/expressions";
import { macro,symbol } from "../compiler/effects";

export type Bonus = "enhancement" | "competence" | "resistance" | "morale" | "insight" | "dodge" | "luck";
export const bonus = (kind: Bonus,p: Target,amount: Numeric) => macro(kind+"bonus",[p,amount]);
export const modify = (kind: "bonus" | "penalty",field: string,p: Target,amount: Numeric,compact = false) =>
  macro("apply"+kind,[symbol(field),p,amount],compact);
export const situational = (p: Target,note: Text,source: Text) =>
  macro("situational",[p === each ? symbol("each") : p,note,source]);
export const extraDamage = (p: Target,amount: Text,kind: Text) => macro("extradamage",[p,amount,kind]);
export const spellResistance = (amount: Numeric) => macro("applysr",[amount]);
export const damageReduction = (id: string,amount: Numeric) => macro("applydr",[symbol(id),amount]);
export const applyValue = (id: string,amount: Numeric) => macro("applyvalue",[symbol(id),amount]);
export const note = (kind: "situational" | "extradamage",p: Target,label: Text,source: Text) =>
  macro(kind,[p,label,source],true);
export const totalLevels = macroValue("totallevelcount");
export const attributeBonus = (id: string) => macroValue("attrbonus1",id);
export const innateRanks = (id: string) => macroField("skillinnate",id);
export const skillBonusField = (id: string) => macroField("skillbonus",id);
export const abilityValue = (id: string) => macroField("value",id);
