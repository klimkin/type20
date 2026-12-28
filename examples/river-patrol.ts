import {
  abilities, abilityModifier, add, against, animalCompanion, animalTrick,
  archetypes, books, casterLevelManeuvers, catalog, channelDice, checks,
  classAbilities, classes, competence, conferredChecks, creatureTypes, dodgeBonus,
  enhancement, equipmentOccupancy, feat, feats, inheritedTemplate, innate, luck,
  maximum, pickOf, raceGroups, ragePower, scaling, senses, situational, skillBonus,
  skills, spells, templates, thrownAttack, wondrousItem,
} from "type20/pf1";

export const outputName = "River-Patrol";
export const originalName = "River Patrol";

const handler = feat({
  id: "fPatHound", name: "Marsh handler",
  requirements: [
    { raceGroup: raceGroups.troll, message: "Only trolls can join the marsh patrol." },
    { companion: classAbilities.animalCompanion, message: "You need an animal companion." },
  ],
  effects: [situational(pickOf(skills.handleAnimal), "+10 racial to train marsh hounds")],
  description: "Take a marsh hound as your companion. Gain +10 on Handle Animal checks to train it.",
});

const hound = animalCompanion({
  id: "cPatHound", name: "Marsh hound", type: creatureTypes.magicalBeast,
  size: "medium", alignment: "N", quadruped: true, hands: 0,
  classes: [classes.druid, classes.ranger, classes.hunter, classes.shaman],
  requirements: [{ masterHas: handler, message: "Take Marsh handler first." }],
  byLevel: {
    1: { STR: 4, DEX: 5, CON: 3, INT: -8, WIS: 3, CHA: -2, naturalArmor: 2, speed: 40 },
    7: { STR: 10, DEX: 3, CON: 7, naturalArmor: 5, sizeChange: 1 },
  },
  grants: [
    innate.ability(senses.darkvision(60)), innate.ability(abilities.scent),
    innate.attack({ kind: "bite", damage: "1d8" }), innate.onHit(abilities.trip, "bite"),
    innate.skill(abilities.survivalBonus, 4, "to follow a scent along a riverbank"),
    innate.regeneration("fire", 2), innate.advancement(abilities.trollhoundDisease, 4),
  ],
  description: "At level 4 the hound can infect prey with its bite. At level 7 it grows Large.",
});

const stone = thrownAttack({
  id: "wPatStone", name: "Thrown river stone", damage: "d6", damageType: "bludgeoning",
  critical: { minimum: 20, multiplier: 2 },
});

const tide = {
  duration: "1 rd.",
  targets: [checks.attack, checks.saves, checks.skills, checks.initiative,
    checks.abilities, checks.concentration, checks.overcomeSpellResistance],
} as const;

export default catalog({
  name: "River Patrol", author: "Type20 contributors",
  records: [
    wondrousItem({
      id: "ioPatRope", name: "Lockkeeper gloves", slot: "hands", cost: 10000,
      effects: [add(skillBonus(pickOf(skills.climb)), competence(10))],
      description: "A rope tightens in your grasp. Gain +10 competence on Climb checks while wearing the gloves.",
    }),
    wondrousItem({
      id: "ioPatReed", name: "Reed slippers", slot: "feet", cost: 2500,
      casterLevel: 5, school: "transmutation", weight: 1,
      effects: [add(skillBonus(pickOf(skills.stealth)), enhancement(5))],
      description: "Woven soles quiet your steps. Gain +5 enhancement on Stealth checks.",
    }),
    wondrousItem({
      id: "ioPatLight", name: "Beacon mantle", slot: "shoulders", cost: 16000,
      casterLevel: 10, school: "necromancy", effects: [channelDice("positive", 2)],
      description: "While worn, add two dice each time you channel positive energy.",
    }),
    animalTrick({
      id: "triPatPass", name: "Clear the dock", dc: 15, requiresFeat: feats.improvedOverrun,
      description: "Run past the crew and let them step aside on your next overrun.",
    }),
    stone,
    casterLevelManeuvers({
      id: "pPatLift", name: "Telekinesis", attack: stone, maxProjectiles: 15,
      maneuvers: ["grapple", "bullRush", "trip", "disarm"], prefix: "Telekinetic ",
      description: "Use caster level and casting ability in place of base attack and Strength. Ignore size. For a violent thrust, throw one object per level, up to 15.",
    }),
    hound, handler,
    inheritedTemplate({
      id: "tmPatFey", name: "Fey-Touched", replaces: templates.feyTouched,
      sources: [books.legacyOfTheFirstWorld, books.heroesFromTheFringe],
      page: 10, summoning: "Requires a connection to the fey.", societyLegal: false,
      challenge: { fromHD: 5, increase: 1 },
      grants: [
        innate.ability(abilities.woodlandStride), innate.ability(abilities.lowLight),
        innate.alternateForm(spells.alterSelf, "one Small or Medium humanoid guise"),
      ],
      defenses: {
        saves: [{ target: checks.will, amount: 2 }],
        reduction: { ability: abilities.coldIronDamageReduction, tiers: [
          { fromHD: 1, amount: 0 }, { fromHD: 5, amount: 5 }, { fromHD: 11, amount: 10 },
        ] },
      },
      familiar: {
        minCasterLevel: 3, feat: feats.improvedFamiliar, waiveFor: archetypes.firstWorldCaller,
        resistanceBase: 5, levelMessage: "Master's caster level 3 required.",
        featMessage: "Improved Familiar feat required.",
      },
      description: "Gain low-light vision, woodland stride, a humanoid guise and +2 Will. Cold iron bypasses the protection gained at 5 and 11 Hit Dice.",
    }),
    conferredChecks({
      ...tide, id: "pPatFlow", name: "Fair Tide", bonus: luck(2),
      description: "Gain +2 luck on attacks, saves, skills, initiative, ability checks, concentration and checks against spell resistance.",
    }),
    conferredChecks({
      ...tide, id: "pPatEbb", name: "Foul Tide", bonus: luck(-2),
      description: "Take a -2 luck penalty on attacks, saves, skills, initiative, ability checks, concentration and checks against spell resistance.",
    }),
    equipmentOccupancy({
      id: "PatOffHand", name: "Free off hand", slot: "offHand", occupiedBy: ["secondary", "double"],
    }),
    ragePower({
      id: "cPatGuard", name: "Guarded Stance", replaces: classAbilities.guardedStance,
      class: classes.barbarian, toggle: "Active", duration: maximum(abilityModifier("CON"), 1),
      bonus: against("melee attacks", add(dodgeBonus, scaling({ base: 1, everyLevels: 6 }))),
      display: ["While raging, add ", " dodge to AC against melee attacks."],
      description: "Spend a move action while raging to guard against melee attacks. Add 1 dodge plus 1 per six levels for your Constitution modifier in rounds (minimum 1).",
    }),
  ],
});
