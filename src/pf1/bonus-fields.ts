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
  armor: ["armorClass", "tACArmor"], shield: ["armorClass", "tACShield"],
} as const;

export const dodgeField = "tACDodge";

export const saveIds = { fortitude: "svFort", reflex: "svRef", will: "svWill", saves: "svAll" } as const;
export const armorClassId = "ArmorClass";
const saves = new Set<string>(Object.values(saveIds));

// A program can address any pick, including a menu of unknown kind.
// Only known owners can safely receive these Pathfinder-specific fields.
export function requireBonusOwner(kind: string, id?: string) {
  if (kind === "resistance" && (!id || !saves.has(id)))
    throw Error("A resistance bonus requires a saving throw target, such as child(\"svWill\").");
  if (kind === "dodge" && id !== armorClassId)
    throw Error("A dodge bonus requires an Armor Class target. Use child(\"ArmorClass\").");
}
