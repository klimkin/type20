import {
  abilities, catalogRef, creatureSubtype, creatureTypes, innate, languages, monster, prose, skills, spells, userSource,
  type Monster, type NativeRecord,
} from "type20/pf1";

const sources = [userSource("T20Bell")];
const subtype = "stT20Skate";
const signal = (spell: NativeRecord<"spell">) => innate.atWill(spell, subtype);

const bellskate = creatureSubtype({
  id: subtype, name: "Bellskate", sources, requiresType: creatureTypes.outsider, societyLegal: false,
  summary: "A flying ray that navigates by the sound of harbor bells.",
  description: prose`
    In Bellwater the tide rises twice. First the river climbs the quay steps. Then a second
    current sweeps over the rooftops, carrying broad, translucent rays from a distant sea.
    Each ray has a hollow bronze spine that rings in sympathy with a single bell on shore.

    **Finding a pilot**\
    Ring the bell once and wait for an answer. Two notes mean the ray will guide a boat.
    Three mean someone has already paid it to lead the boat astray.
  `,
  classSkills: [skills.fly, skills.swim, skills.perception, skills.bluff],
  grants: [
    innate.flight(60, "good"), innate.ability(abilities.lowLight), innate.ability(languages.auran),
    innate.rated(abilities.coldIronDamageReduction, 2), innate.regeneration("acid", 1), innate.ability(abilities.spellResistance),
    innate.summon(abilities.summon, 2, 1, "One ferry bellskate at high tide (40%)"),
    innate.attack({ kind: "wings", count: 2, damage: "1d3", role: "secondary" }),
    innate.attack({ kind: "sting", damage: "1d4", role: "primary", twoHanded: true }),
    signal(spells.light), signal(spells.majorImage), signal(spells.alterSelf),
    signal(spells.charmPerson), signal(spells.command), signal(spells.suggestion), signal(spells.scare),
    signal(spells.seeInvisibility), innate.atWill(spells.seeAlignment, subtype, { sense: true }),
  ],
  perHitDie: {
    armor: true, spellcasting: true, spellSource: subtype, ability: abilities.regeneration,
    innateSkills: [skills.swim, skills.perception], resistanceBase: 6,
  },
});

const deepwater = {
  improve: [{ ability: abilities.coldIronDamageReduction, amount: 3 }],
  ranksPerHitDie: [skills.fly], bonusLanguageCountAdjustment: -1,
};
type Skate = Pick<Monster, "id" | "name" | "hitDice" | "challenge" | "modifiers" | "grants" | "description">
  & Partial<typeof deepwater>;

function skate({ name, hitDice, grants, ...traits }: Skate) {
  return monster({
    ...traits, name: `Bellskate, ${name}`, pickName: `${name} bellskate`, sources,
    size: "medium", type: creatureTypes.outsider, role: "spellcaster", alignment: "N",
    environment: "Tidal rivers and harbors", organization: "Solitary or choir (3–6)", treasure: "None",
    hitDice, hp: Math.floor(hitDice * 5.5), casterLevel: hitDice,
    grants: [innate.ability(catalogRef(bellskate)), ...grants],
  });
}

export const bellskates = [
  bellskate,
  skate({
    id: "rT20Ferry", name: "Ferry", hitDice: 3, challenge: 3, modifiers: { DEX: 6, WIS: 4 },
    grants: [innate.energyDamage("sting", "cold", "1d4")],
    description: "Frost traces a safe channel on the water beneath this ray. The marks melt as the boat passes.",
  }),
  skate({
    id: "rT20Buoy", name: "Buoy", hitDice: 4, challenge: 4, modifiers: { CON: 6, CHA: 4 },
    grants: [innate.energyDamage("sting", "fire", "1d6")],
    description: "A buoy bellskate basks on a chimney all day. At dusk its glowing tail marks a submerged wreck.",
  }),
  skate({
    id: "rT20Keel", name: "Keel", ...deepwater, hitDice: 5, challenge: 6, modifiers: { STR: 6, CON: 4 },
    grants: [innate.energyDamage("sting", "acid", "1d8")],
    description: "Shipwrights hire these rays to strip barnacles. An unpaid ray strips the copper sheathing too.",
  }),
  skate({
    id: "rT20Hush", name: "Hush", ...deepwater, hitDice: 8, challenge: 8, modifiers: { DEX: 8, INT: 6 },
    grants: [innate.poison(abilities.strengthPoison, "sting", 2, 4)],
    description: prose`
      **At low tide**\
      A hush bellskate slips into the belfry and wraps its wings around the clapper.
      Its venom leaves the bell keeper too weak to pull the rope.
    `,
  }),
  skate({
    id: "rT20Squall", name: "Squall", ...deepwater, hitDice: 9, challenge: 10, modifiers: { STR: 4, WIS: 8, CHA: 6 },
    grants: [innate.energyDamage("sting", "electricity", "3d6"), innate.ability(abilities.electricityImmunity)],
    description: "Lightning catches in its spines. A single dive through the bell tower can sound every alarm in town.",
  }),
];
