import { record } from "../adjustment";
import type { NamedRef, Publication } from "../compiler/records";
import { components } from "./components";

function named<K extends string>(recordType: K, id: string, name: string): NamedRef<K> {
  return { kind: "reference", recordType, id, name };
}

export const pathfinderClass = (id: string, name: string) => named("class", id, name);
export const classes = {
  barbarian: pathfinderClass("cHelpBbn", "Barbarian"),
  druid: pathfinderClass("cHelpDrd", "Druid"),
  hunter: pathfinderClass("cHelpHnt", "Hunter"),
  investigator: pathfinderClass("cHelpInv", "Investigator"),
  ranger: pathfinderClass("cHelpRgr", "Ranger"),
  rogue: pathfinderClass("cHelpRog", "Rogue"),
  shaman: pathfinderClass("cHelpSha", "Shaman"),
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
  alterSelf: { ...record(components.spells, "spAlteSel2", "Alter Self"), polymorphEffect: "AlterSelf" },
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
  powerAttack: record(components.feats, "fPowerAtt", "Power Attack"),
  rapidShot: record(components.feats, "fRapidShot", "Rapid Shot"),
  improvedFamiliar: record(components.feats, "fImpFamil", "Improved Familiar"),
  improvedOverrun: record(components.feats, "fImpOver", "Improved Overrun"),
};

export const abilities = {
  lowLight: record(components.racialAbilities, "raLowLight", "Low-Light Vision"),
  pounce: record(components.racialAbilities, "raPounce", "Pounce"),
  grab: record(components.racialAbilities, "raGrab", "Grab"),
  scent: record(components.abilities, "xScent", "Scent"),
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
export const raceGroups = { troll: named("raceGroup", "Troll", "Troll") };
export const languages = { auran: named("language", "lAuran", "Auran") };

export function userSource(source: string, name?: string): Publication {
  return name === undefined ? { source } : { source, parent: "UserParent", name };
}

const playerCompanion = (source: string, name: string): Publication => ({ source, parent: "PCHeader", name });
export const books = {
  advancedPlayersGuide: { source: "APG" },
  legacyOfTheFirstWorld: playerCompanion("PCLegaFirW", "Legacy of the First World"),
  heroesFromTheFringe: playerCompanion("PCHeroFrin", "Heroes from the Fringe"),
};
