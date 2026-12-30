import { type Component, record } from "../adjustment";
import type { NamedRef, Publication } from "../compiler/records";
import { components } from "./components";

// Unlike an arbitrary record(query, id), a catalog entry has a known kind.
function installed<K extends string, C extends string>(source: Component<K, C>, id: string, name: string) {
  return { ...record(source, id, name), exactKind: true } as const;
}

function named<K extends string>(recordType: K, id: string, name: string): NamedRef<K> {
  return { kind: "reference", recordType, id, name };
}

const pathfinderClass = <I extends string>(id: I, name: string) => ({ ...named("class", id, name), id });
export const classes = {
  wizard: pathfinderClass("cHelpWiz", "Wizard"),
  cleric: pathfinderClass("cHelpClr", "Cleric"),
  unchainedBarbarian: pathfinderClass("cHelpBbnUn", "Barbarian (Unchained)"),
  barbarian: pathfinderClass("cHelpBbn", "Barbarian"),
  druid: pathfinderClass("cHelpDrd", "Druid"),
  hunter: pathfinderClass("cHelpHnt", "Hunter"),
  investigator: pathfinderClass("cHelpInv", "Investigator"),
  ranger: pathfinderClass("cHelpRgr", "Ranger"),
  rogue: pathfinderClass("cHelpRog", "Rogue"),
  shaman: pathfinderClass("cHelpSha", "Shaman"),
};

export const creatureTypes = {
  animal: { ...named("creatureType", "tpAnimal", "Animal"), key: "animal" as const },
  magicalBeast: { ...named("creatureType", "tpMagBeast", "Magical Beast"), key: "magicalBeast" as const },
  outsider: { ...named("creatureType", "tpOutsider", "Outsider"), key: "outsider" as const },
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
  dagger: installed(components.weapons, "wDagger", "Dagger"),
  longspear: installed(components.weapons, "wLongspear", "Longspear"),
};

export const equipment = {
  coldWeatherOutfit: installed(components.gear, "fClothCold", "Cold weather outfit"),
  furs: installed(components.gear, "gFurs", "Furs"),
};

export const spells = {
  alterSelf: { ...installed(components.spells, "spAlteSel2", "Alter Self"), polymorphEffect: "AlterSelf" },
  charmPerson: installed(components.spells, "spCharPer1", "Charm Person"),
  command: installed(components.spells, "spCommand1", "Command"),
  light: installed(components.spells, "spLight0", "Light"),
  majorImage: installed(components.spells, "spMajoIma3", "Major Image"),
  scare: installed(components.spells, "spScare2", "Scare"),
  seeAlignment: installed(components.spells, "spSeeAlig1", "See Alignment"),
  seeInvisibility: installed(components.spells, "spSeeInv2", "See Invisibility"),
  seeInvisibilityLevel3: installed(components.spells, "spSeeInv3", "See Invisibility"),
  suggestion: installed(components.spells, "spSuggest3", "Suggestion"),
};

export const feats = {
  powerAttack: installed(components.feats, "fPowerAtt", "Power Attack"),
  rapidShot: installed(components.feats, "fRapidShot", "Rapid Shot"),
  improvedFamiliar: installed(components.feats, "fImpFamil", "Improved Familiar"),
  improvedOverrun: installed(components.feats, "fImpOver", "Improved Overrun"),
};

export const abilities = {
  lowLight: installed(components.racialAbilities, "raLowLight", "Low-Light Vision"),
  pounce: installed(components.racialAbilities, "raPounce", "Pounce"),
  grab: installed(components.racialAbilities, "raGrab", "Grab"),
  scent: installed(components.abilities, "xScent", "Scent"),
  changeShape: installed(components.racialAbilities, "raChangeSh", "Change Shape"),
  coldIronDamageReduction: installed(components.abilities, "xDamRdIron", "Damage reduction / cold iron"),
  electricityImmunity: installed(components.racialAbilities, "raAOoEImEl", "Electricity immunity"),
  regeneration: installed(components.abilities, "xRegen", "Regeneration"),
  spellResistance: installed(components.abilities, "xSplRs", "Spell Resistance"),
  strengthPoison: installed(components.racialAbilities, "raPoiSTR", "Strength poison"),
  summon: installed(components.racialAbilities, "raSummon", "Summon"),
  survivalBonus: installed(components.racialAbilities, "raSurvival", "Survival bonus"),
  trip: installed(components.racialAbilities, "raTrip", "Trip"),
  trollhoundDisease: installed(components.racialAbilities, "raTroDisea", "Trollhound disease"),
  woodlandStride: installed(components.racialAbilities, "raWoodStr", "Woodland Stride"),
};

export const classAbilities = {
  animalCompanion: named("classAbility", "cAnimComp", "Animal Companion"),
  unchainedGuardedStance: named("classAbility", "cBbnGuStUn", "Guarded Stance (Unchained)"),
  guardedStance: named("classAbility", "cBbnGuardS", "Guarded Stance"),
};
export const archetypes = { firstWorldCaller: named("archetype", "arWizFirstWorldCa", "First World Caller") };
export const templates = { feyTouched: named("template", "tmFeyTouch", "Fey-Touched") };
// RaceGroup tags classify heroes. They have no corresponding pick ID.
export type RaceGroup = { readonly group: "RaceGroup"; readonly tag: string };
export const raceGroups = { troll: { group: "RaceGroup", tag: "Troll" } } as const satisfies Record<string, RaceGroup>;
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
