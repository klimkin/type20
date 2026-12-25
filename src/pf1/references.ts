import { record } from "../adjustment";
import type { NamedRef } from "../compiler/records";
import { components, records } from "./components";

function named<K extends string>(recordType: K, id: string, name: string): NamedRef<K> {
  return { kind: "reference", recordType, id, name };
}

export const classes = {
  barbarian: named("class", "cHelpBbn", "Barbarian"),
  druid: named("class", "cHelpDrd", "Druid"),
  hunter: named("class", "cHelpHnt", "Hunter"),
  ranger: named("class", "cHelpRgr", "Ranger"),
  shaman: named("class", "cHelpSha", "Shaman"),
};

export const creatureTypes = {
  animal: named("creatureType", "tpAnimal", "Animal"),
  magicalBeast: named("creatureType", "tpMagBeast", "Magical Beast"),
  outsider: named("creatureType", "tpOutsider", "Outsider"),
};

export const domains = {
  chaos: named("domain", "cdChaos", "Chaos"),
  destruction: named("domain", "cdDestruct", "Destruction"),
  greed: named("domain", "cdGreed", "Greed"),
  law: named("domain", "cdLaw", "Law"),
  trickery: named("domain", "cdTrickery", "Trickery"),
  tyranny: named("domain", "cdTyranny", "Tyranny"),
};

export const weapons = {
  dagger: record(components.weapons, "wDagger", "Dagger"),
  longspear: record(components.weapons, "wLongspear", "Longspear"),
};

export const equipment = {
  coldWeatherOutfit: record(components.gear, "fClothCold", "Cold weather outfit"),
  furs: record(components.gear, "gFurs", "Furs"),
};

export const spells = {
  alterSelf: record(components.spells, "spAlteSel2", "Alter Self"),
  charmPerson: record(components.spells, "spCharPer1", "Charm Person"),
  command: record(components.spells, "spCommand1", "Command"),
  light: record(components.spells, "spLight0", "Light"),
  majorImage: record(components.spells, "spMajoIma3", "Major Image"),
  scare: record(components.spells, "spScare2", "Scare"),
  seeAlignment: record(components.spells, "spSeeAlig1", "See Alignment"),
  seeInvisibility: record(components.spells, "spSeeInv2", "See Invisibility"),
  seeInvisibilityLevel3: record(components.spells, "spSeeInv3", "See Invisibility"),
  suggestion: record(components.spells, "spSuggest3", "Suggestion"),
};

export const feats = {
  powerAttack: records.powerAttack, rapidShot: records.rapidShot,
  improvedFamiliar: record(components.feats, "fImpFamil", "Improved Familiar"),
  improvedOverrun: record(components.feats, "fImpOver", "Improved Overrun"),
};

export const abilities = {
  lowLight: records.lowLight, scent: records.scent, grab: records.grab, pounce: records.pounce,
  changeShape: record(components.racialAbilities, "raChangeSh", "Change Shape"),
  coldIronDamageReduction: record(components.abilities, "xDamRdIron", "Damage reduction / cold iron"),
  electricityImmunity: record(components.racialAbilities, "raAOoEImEl", "Electricity immunity"),
  regeneration: record(components.abilities, "xRegen", "Regeneration"),
  spellResistance: record(components.abilities, "xSplRs", "Spell Resistance"),
  strengthPoison: record(components.racialAbilities, "raPoiSTR", "Strength poison"),
  summon: record(components.racialAbilities, "raSummon", "Summon"),
  survivalBonus: record(components.racialAbilities, "raSurvival", "Survival bonus"),
  trip: record(components.racialAbilities, "raTrip", "Trip"),
  trollhoundDisease: record(components.racialAbilities, "raTroDisea", "Trollhound disease"),
  woodlandStride: record(components.racialAbilities, "raWoodStr", "Woodland Stride"),
};

export const classAbilities = {
  animalCompanion: named("classAbility", "cAnimComp", "Animal Companion"),
  guardedStance: named("classAbility", "cBbnGuardS", "Guarded Stance"),
};
export const archetypes = { firstWorldCaller: named("archetype", "arWizFirstWorldCa", "First World Caller") };
export const templates = { feyTouched: named("template", "tmFeyTouch", "Fey-Touched") };
export const languages = { auran: named("language", "lAuran", "Auran") };
