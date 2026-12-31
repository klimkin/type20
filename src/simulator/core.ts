import type { Progression } from "./advancement";

// Core Rulebook, Classes and NPC Classes. Level keys in these schedules
// are class levels. The package containing this data owns its revision.
const warrior = ["skClimb", "skCraf*", "skHandleAn", "skIntim", "skProf*", "skRide", "skSwim"];
const trained = ["skAppraise", "skCraf*", "skLinguist", "skProf*", "skSpellcr"];
const martial = { die: 10, attack: 4, good: ["svFort"], ranks: 2 } as const;
const odd = [1,3,5,7,9,11,13,15,17,19];
const even = [2,4,6,8,10,12,14,16,18,20];
const foretellLevel = 8;

export const coreProgression: Progression = {
  proficiencies: {
    Fighter: ["simple","martial","light","medium","heavy","shield","tower"],
    Warrior: ["simple","martial","light","medium","heavy","shield","tower"],
    Rogue: ["simple","light","wHandCrossbow","wRapier","wSap","wShortbow","wShortsword"],
    Wizard: ["wClub","wDagger","wHeavyCrossbow","wLightCrossbow","wQuarterstaff"],
    Cleric: ["simple","light","medium","shield"],
  },
  trainedOnly: ["skDisable","skHandleAn","skLinguist","skProf*","skSleight","skSpellcr","skUseMagic"],
  // Core Rulebook, Humans, Bonus Feat and Skilled.
  races: { rHuman: { ranksPerLevel: 1, bonusFeats: [1] } },
  classes: {
    Warrior: { ...martial, skills: warrior, features: {}, choices: {} },
    Fighter: {
      ...martial, skills: [...warrior, "skKnowDun", "skKnowEng", "skSurvival"],
      features: { bravery: [2,6,10,14,18], armorTraining: [3,7,11,15], armorMastery: [19] },
      choices: { combatFeat: [1, ...even], weaponTraining: [5,9,13,17], weaponMastery: [20] },
    },
    Rogue: {
      die: 8, attack: 3, good: ["svRef"], ranks: 8,
      skills: ["skAcrobat", "skAppraise", "skBluff", "skClimb", "skCraf*", "skDiplo", "skDisable",
        "skDisguise", "skEscape", "skIntim", "skKnowDun", "skKnowLoc", "skLinguist", "skPercep", "skPerf*",
        "skProf*", "skSenseMot", "skSleight", "skStealth", "skSwim", "skUseMagic"],
      features: { sneakAttack: odd, trapfinding: [1], evasion: [2], trapSense: [3,6,9,12,15,18],
        uncannyDodge: [4], improvedUncannyDodge: [8], advancedTalents: [10], masterStrike: [20] },
      choices: { rogueTalent: even },
    },
    Wizard: {
      die: 6, attack: 2, good: ["svWill"], ranks: 2,
      skills: [...trained, "skFly", "skKnow*"],
      features: { cantrips: [1], scribeScroll: [1] },
      choices: { bond: [1], school: [1], wizardFeat: [5,10,15,20] },
    },
    Cleric: {
      die: 8, attack: 3, good: ["svFort", "svWill"], ranks: 2,
      skills: [...trained, "skDiplo", "skHeal", "skKnowArca", "skKnowHist", "skKnowNobl",
        "skKnowPlan", "skKnowRel", "skSenseMot"],
      features: { aura: [1], channelEnergy: odd, orisons: [1], spontaneousConversion: [1] },
      choices: { domain: [1,1] },
    },
  },
  initiativeFeature:{ name:"forewarned",class:"Wizard",divisor:2,minimum:1 },
  optionSlots:{ rogueTalent:{ combatTrick:"combatFeat",feat:"feat" } },
  optionRequirements: {
    rogueTalent:{
      finesseRogue:{ requiresRule:true },weaponTraining:{ requiresRule:true },
      minorMagic:{ intelligence:10 }, majorMagic:{ intelligence:11,feature:"minorMagic" },
      cripplingStrike:{ level:10 }, defensiveRoll:{ level:10 }, dispellingAttack:{ level:10,feature:"majorMagic" },
      improvedEvasion:{ level:10 }, opportunist:{ level:10 }, skillMastery:{ level:10 },
      slipperyMind:{ level:10 }, feat:{ level:10 },
    },
  },
  options: {
    weaponTraining: Object.fromEntries(["axes","bladesHeavy","bladesLight","bows","close","crossbows","double",
      "flails","hammers","monk","natural","polearms","spears","thrown"].map(group => [group,{}])),
    weaponMastery: { wLongsword: {}, wDagger: {}, wLongbow: {}, wGreatsword: {} },
    rogueTalent: Object.fromEntries(["bleedingAttack","combatTrick","fastStealth","finesseRogue","ledgeWalker",
      "majorMagic","minorMagic","quickDisable","resiliency","rogueCrawl","slowReactions","standUp",
      "surpriseAttack","trapSpotter","weaponTraining","cripplingStrike","defensiveRoll","dispellingAttack",
      "improvedEvasion","opportunist","skillMastery","slipperyMind","feat"].map(id => [id,{ [id]:[0] }])),
    bond: { object: {}, familiar: {} },
    school: {
      foresight: { forewarned: [1], prescience: [1], foretell: [foretellLevel] },
      universalist: { handOfTheApprentice: [1], metamagicMastery: [8] },
      evocation: { intenseSpells: [1], forceMissile: [1], elementalWall: [8] },
    },
    domain: {
      air: { lightningArc: [1], electricityResistance: [6,12], electricityImmunity: [20] },
      knowledge: { loreKeeper: [1], remoteViewing: [6] },
    },
  },
  skills: {
    aSTR: ["skClimb", "skSwim"],
    aDEX: ["skAcrobat", "skDisable", "skEscape", "skFly", "skRide", "skSleight", "skStealth"],
    aINT: ["skAppraise", "skCraf*", "skLinguist", "skSpellcr", "skKnow*"],
    aWIS: ["skHeal", "skPercep", "skProf*", "skSenseMot", "skSurvival"],
    aCHA: ["skBluff", "skDiplo", "skDisguise", "skHandleAn", "skIntim", "skPerf*", "skUseMagic"],
  },
};

// Core and Ultimate Combat spell entries. Times use six-second ticks.
// Use additional catalog records to extend these worked examples.
export const coreSpells: import("./magic").SpellList = {
  dispelMagic: { tags:["sRange.Medium","sDuration.Instant"],
    components:{verbal:true,somatic:true},dispel:true,
    school:"abjuration",levels:{Wizard:3,Cleric:3} },
  readMagic: { tags:["sRange.Personal","sDuration.Minute","sDuration.PerLevel"],
    components:{verbal:true,somatic:true,focus:"crystal or prism"},
    school: "divination", levels: { Wizard: 0, Cleric: 0 }, memory: true, ticksPerLevel: 100 },
  light: { tags:["sRange.Touch","sDuration.Minute","sDuration.PerLevel"],
    components:{verbal:true,somatic:false,material:true},divineComponents:{verbal:true,somatic:false,divineFocus:true},
    school: "evocation", levels: { Wizard: 0, Cleric: 0 }, ticksPerLevel: 100 },
  protectionFromEvil: { tags:["sRange.Touch","sDuration.Minute","sDuration.PerLevel"],
    components:{verbal:true,somatic:true,material:true},divineComponents:{verbal:true,somatic:true,divineFocus:true},
    school: "abjuration", levels: { Wizard: 1, Cleric: 1 }, alignment: "good",
    ticksPerLevel: 10, domains: { good: 1 } },
  cureLightWounds: { tags:["sRange.Touch","sDuration.Instant"],
    components:{verbal:true,somatic:true},
    school: "conjuration", levels: { Cleric: 1 }, conversion: "positive" },
  inflictLightWounds: { tags:["sRange.Touch","sDuration.Instant"],
    components:{verbal:true,somatic:true},
    school: "necromancy", levels: { Cleric: 1 }, conversion: "negative" },
  obscuringMist: { tags:["sRange.Feet","sDuration.Minute","sDuration.PerLevel","sDuration.Dismiss"],
    components:{verbal:true,somatic:true},
    school: "conjuration", levels: { Wizard: 1, Cleric: 1 }, domains: { air: 1 }, ticksPerLevel: 10 },
  scorchingRay: { tags:["sRange.Close","sDuration.Instant"],
    components:{verbal:true,somatic:true},
    school: "evocation", levels: { Wizard: 2 },
    rays: { first: 3, every: 4, maximum: 3, dice: 4, sides: 6, energy: "fire" } },
  arcaneEye: { tags:["sRange.Unlimited","sDuration.Minute","sDuration.PerLevel"],
    components:{verbal:true,somatic:true,material:true},
    school: "divination", levels: { Wizard: 4 }, ticksPerLevel: 10, castingTicks: 100 },
  communalDarkvision: { tags:["sRange.Touch","sDuration.Hour","sDuration.PerLevel"],
    components:{verbal:true,somatic:true,material:true},
    school: "transmutation", levels: { Wizard: 3 }, ticksPerLevel: 600, communalUnit: 600 },
  haste: { tags:["sRange.Close","sDuration.Round","sDuration.PerLevel"],
    components:{verbal:true,somatic:true,material:true},counters:["slow"],
    school: "transmutation", levels: { Wizard: 3 }, ticksPerLevel: 1, targetsPerLevel: 1 },
  slow: { tags:["sRange.Close","sDuration.Round","sDuration.PerLevel"],
    components:{verbal:true,somatic:true,material:true},counters:["haste"],
    school: "transmutation", levels: { Wizard: 3 }, ticksPerLevel: 1, targetsPerLevel: 1,
    restriction: "staggered" },
};

export const corePowers: import("./magic").Powers = {
  familiars: { toad: { field: "hp", bonus: 3 }, cat: { field: "skStealth", bonus: 3 } },
  domains: { air: { id: "lightningArc", requiredLevel: 1, daily: 3, range: 30, dice: 1, sides: 6,
    energy: "electricity", attack: "rangedTouch" } },
};

// Advanced Player's Guide, Foresight. Power activation and the recipient
// adjustments in rules/foretell.ts have independent owners.
export const corePools: readonly import("./resources").PoolRule[] = [
  { id:"prescience", class:"Wizard", feature:"prescience", base:3, ability:"aINT", recovery:"daily", controls:[] },
  { id:"foretell", class:"Wizard", minimumClassLevel:foretellLevel, feature:"foretell", perLevel:1, recovery:"daily", controls:[] },
];
