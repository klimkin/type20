// Luck and morale have separate nonstacking penalty fields.
export const signedFields = {
  luck: { label: "Luck", bonus: "BonLuck", penalty: "PenLuck" },
  morale: { label: "Morale", bonus: "BonMorale", penalty: "PenMorale" },
} as const;

export function signedField(type: string) {
  return Object.hasOwn(signedFields, type) ? signedFields[type as keyof typeof signedFields] : undefined;
}

export const bonusFields = {
  alchemical: "BonAlch", circumstance: "ModCirc", competence: "BonComp", enhancement: "BonEnhance", insight: "BonInsight",
  luck: signedFields.luck.bonus, morale: signedFields.morale.bonus, profane: "BonProfane", sacred: "BonSacred", trait: "BonTrait",
} as const;

export const restrictedBonusFields = {
  resistance: ["save", "svResist"], deflection: ["armorClass", "tACDeflect"],
} as const;

export const dodgeField = "tACDodge";
