import { abilityScore, add, adjustment, characterLevel, enhancement } from "type20/pf1";
import { expect, test } from "bun:test";
import { guidance, applyEffects, createSimulator, elapse, interrupt, type Caster, type Preparation, type SpellItem } from "type20/simulator";
import { buildCatalog, buildRulesPackage } from "type20/simulator/build";
import { corePowers, coreSpells, coreProgression } from "type20/simulator/core";

const engine = createSimulator({ ...buildCatalog("magic"), spells: coreSpells, powers: corePowers });
const hero = { scores: { aINT: 16, aWIS: 14, aCHA: 14 }, classes: { Wizard: 3, Cleric: 1 } };
const book = { id: "first", pages: 100, accessible: true, spells: ["protectionFromEvil","light","arcaneEye",
  "haste","communalDarkvision","scorchingRay","obscuringMist"] };
const protection: Preparation = { id: "ward", spell: "protectionFromEvil", slots: ["1:1"] };
const wizard: Caster = { id: "mage", class: "Wizard", books: [book], school: "universalist",
  preparations: [protection], bond: "object" };
const cleric: Caster = { id: "priest", class: "Cleric", domains: ["air","knowledge"], alignment: ["good"],
  preparations: [protection,{ id: "cloud", spell: "obscuringMist", slots: ["1:domain"] },
    { id: "orison", spell: "light", slots: ["0:1"] }] };
const prepared = { instance: "cast", via: { kind: "prepared", id: "ward" }, targets: ["pc"] } as const;
const day = { mode: "daily", quiet: true, minutes: 60, recent: [],
  rest: { minutes: 480, interruptions: 0, uninterrupted: 60 } } as const;
const later = { mode: "later", quiet: true, minutes: 15 } as const;
function caster(c: Caster, level?: number) {
  const classes = level ? { ...hero.classes, [c.class]: level } : hero.classes;
  return engine.spells({ character: { ...hero, classes }, entries: [] }, c);
}

// Core Rulebook, Wizard and Cleric tables, bonus spells, Protection from Evil.
test("D1 one spell on two lists retains the preparation's class and resource", () => {
  const arcane = caster(wizard), divine = caster(cleric);
  expect(arcane.daily).toEqual([4,3,2]);
  expect(divine.daily).toEqual([3,2]);
  expect(divine.slots.filter(s => s.type === "domain")).toHaveLength(1);
  expect(arcane.cast(prepared)).toMatchObject({ casterLevel: 3, concentration: 6, dc: 14, duration: 30,
    costs: [{ source: "mage", kind: "slot", id: "ward" }] });
  expect(divine.cast(prepared)).toMatchObject({ casterLevel: 1, concentration: 3, dc: 13, duration: 10,
    costs: [{ source: "priest", kind: "slot", id: "ward" }] });
  expect(caster({ ...wizard, preparations: [{ ...protection, spent: true }] }).cast(prepared).available).toBe(false);
  expect(divine.cast(prepared).available).toBe(true);
});

// Core Rulebook, Adding Spells to a Wizard's Spellbook, Writing a New Spell, Read Magic.
test("D2 free selections, scroll study, writing, capacity, retry and a second book", () => {
  const empty = { ...book, id: "new", spells: [], pages: 2 };
  const mage = caster({ ...wizard, books: [empty], preparations: [] });
  expect(mage.free).toEqual({ firstLevel: 6, later: 4, cantrips: ["light","readMagic"] });
  const scroll: SpellItem = { id: "paper", kind: "scroll", spell: "scorchingRay", casterLevel: 3,
    charges: 1, deciphered: true, tradition: "Wizard" };
  expect(mage.copy("new",scroll,true)).toMatchObject({ studyMinutes: 60, dc: 17, writeMinutes: 120, pages: 2, gp: 40,
    proposed: { book: { spells: ["scorchingRay"] }, removeFromScroll: "paper" } });
  const failure = mage.copy("new",scroll,false);
  expect(failure.retryDays).toBe(7);
  expect(failure.proposed).toBeUndefined();
  expect(scroll.charges).toBe(1);
  expect(caster({ ...wizard, books: [{ ...empty, pages: 1 }] }).copy("new",scroll,true).proposed).toBeUndefined();
  expect(mage.prepare([{ id: "memory", spell: "readMagic", slots: ["0:1"] }],later).reasons).toEqual([]);
  const other = caster({ ...wizard, books: [{ ...empty, accessible: false }, book], preparations: [] });
  expect(other.prepare([protection],later).reasons).toEqual([]);
});

// Core Rulebook, Arcane Bond and Arcane School, Extend Spell.
test("D3 specialty, opposition, extended preparations and mutually exclusive bonds", () => {
  const evoker: Caster = { ...wizard, school: "evocation", opposition: ["abjuration","illusion"],
    preparations: [], extend: true };
  const mage = caster(evoker);
  expect(mage.prepare([protection],day).proposed).toBeUndefined();
  expect(mage.prepare([{ ...protection, slots: ["1:1","1:2"] }],day).proposed!.preparations).toHaveLength(1);
  expect(mage.prepare([{ ...protection, slots: ["1:1","1:school"] }],day).proposed).toBeUndefined();
  expect(mage.prepare([{ id: "ray", spell: "scorchingRay", slots: ["2:school"] }],day).reasons).toEqual([]);
  const bond = { instance: "bond", via: { kind: "bond", spell: protection.spell }, targets: ["pc"] } as const;
  expect(mage.cast(bond).available).toBe(false);
  expect(caster(wizard).cast({ ...bond, via: { ...bond.via, extend: true } }).available).toBe(false);
  const extended = caster({ ...wizard, extend: true, preparations: [{ ...protection, slots: ["2:1"], extend: true }] });
  expect(extended.cast(prepared)).toMatchObject({ baseLevel: 1, effectiveLevel: 1, occupiedLevel: 2, duration: 60, dc: 14 });
  const pet = caster({ ...wizard, bond: "familiar", familiar: { kind: "toad", inReach: true, withinMile: true } });
  expect(pet.familiar).toEqual({ alertness: true, benefit: { field: "hp", bonus: 3 } });
  expect(pet.cast(bond).available).toBe(false);
});

// Core Rulebook, Preparing Wizard Spells, Preparing Divine Spells and Recent Casting Limit.
test("D4 rest, prayer and filling open slots do not reset unrelated preparations", () => {
  const used = { ...protection, spent: true };
  const mage = caster({ ...wizard, preparations: [used] });
  expect(mage.prepare([protection],later).proposed).toBeUndefined();
  expect(caster(wizard).prepare([protection],later).proposed).toBeUndefined();
  const spare = { ...protection, id: "extra", slots: ["1:2"] };
  expect(mage.prepare([spare],later).proposed!.preparations).toEqual([used,spare]);
  expect(mage.prepare([spare],{ ...later, minutes: 14 }).proposed).toBeUndefined();
  expect(mage.prepare([protection],{ ...day, recent: ["ward"] }).proposed).toBeUndefined();
  expect(mage.prepare([protection],{ ...day, rest: { ...day.rest, interruptions: 1 } }).proposed).toBeUndefined();
  expect(mage.prepare([protection],day).reasons).toEqual([]);
  expect(caster(cleric).prepare([protection],day).proposed).toBeUndefined();
  expect(caster(cleric).prepare([protection],{ ...day, prayerTime: true }).reasons).toEqual([]);
  expect(mage.cast(prepared).available).toBe(false);
  for (const c of [cleric,wizard]) {
    const source = caster({ ...c, preparations: [{ id: "ward", spell: "light", slots: ["0:1"] }] });
    expect(source.cast(prepared)).toMatchObject({ available: true, costs: [] });
  }
});

// Cleric, Channel Energy, Spontaneous Casting, Alignment and Air Domain.
test("D5 polarity controls healing, damage and conversion but only channeling spends the pool", () => {
  const good = caster(cleric,3);
  expect(good.channel("damage")).toMatchObject({ maximum: 5, dice: 2, sides: 6, dc: 13, save: "Will", target: "undead" });
  expect(good.channel("heal").costs).toEqual(good.channel("damage").costs);
  expect(caster({ ...cleric, channelSpent: 5 },3).channel("heal").costs).toEqual([]);
  expect(good.domainPower("air")).toMatchObject({ maximum: 5, dice: 1, bonus: 1, energy: "electricity" });
  const convert = (id: string) => good.cast({ instance: "healing", via: { kind: "prepared", id, convert: "cureLightWounds" } });
  expect(convert("ward").costs).toEqual([{ source: "priest", kind: "slot", id: "ward" }]);
  for (const id of ["cloud","orison"]) expect(convert(id).available).toBe(false);
  const evil = caster({ ...cleric, alignment: ["evil"] },3);
  expect(evil.channel("damage").target).toBe("living");
  expect(evil.cast(prepared).available).toBe(false);
});

// Core Rulebook, Scorching Ray and Magic Items, Scrolls and Wands.
test("D6 the source determines ray count and cost, with a separate attack per ray", () => {
  const mage = caster(wizard);
  const spell = "scorchingRay";
  const wand: SpellItem = { kind: "wand", id: "stick", charges: 2, casterLevel: 8, spell, tradition: "Wizard" };
  const use = { instance: "rays", via: { kind: "item", item: wand } } as const;
  const result = mage.cast({ ...use, hits: [false,true] });
  expect(result.rays).toMatchObject([{ dice: 0 },{ dice: 4, sides: 6, energy: "fire", attack: "rangedTouch" }]);
  expect(result.costs).toEqual([{ source: "mage", kind: "wand", id: "stick" }]);
  expect(caster(cleric).cast(use).available).toBe(false);
  for (const [casterLevel,n] of [[3,1],[8,2],[11,3]] as const) {
    const roll = mage.cast({ instance: "preview", via: { kind: "roll", spell, casterLevel } });
    expect(roll.rays).toHaveLength(n);
    expect(roll.costs).toEqual([]);
  }
  const item = { ...wand, id: "paper", kind: "scroll" as const, deciphered: true };
  expect(mage.cast({ ...use, via: { kind: "item", item } })).toMatchObject({ available: false, checkDC: 9, costs: [] });
  expect(mage.cast({ ...use, via: { kind: "item", item, checkPassed: true } }).costs[0]!.kind).toBe("scroll");
});

// Arcane Eye, 10 minutes casting and 1 minute per level. D7's interruption choice belongs to the GM.
test("D7 complete within an elapsed interval and age the new spell only for the remainder", () => {
  const cast = caster(wizard,8).cast({ instance: "eye", via: { kind: "bond", spell: "arcaneEye" }, targets: ["pc"] });
  expect(cast).toMatchObject({ costs: [], effects: [], pending: { remaining: 100 } });
  const first = elapse({ effects: [], pending: cast.pending! },40);
  expect(first.pending!.remaining).toBe(60);
  expect(first.costs).toEqual([]);
  const second = elapse(first,90);
  expect(second.effects[0]!.remaining).toBe(50);
  expect(second.costs).toEqual([{ source: "mage", kind: "bond", id: "bond" }]);
  expect(elapse(second,1).costs).toEqual([]);
  for (const policy of ["spend","release"] as const) {
    const end = interrupt(first,policy);
    expect(end.effects).toEqual([]);
    expect(end.costs.length).toBe(Number(policy === "spend"));
  }
});

// Communal Darkvision in hourly increments and Haste, one creature per level.
test("D8 split timers and shared timers retain separate target identities", () => {
  const mage = caster(wizard,8);
  const communal = { instance: "dark", via: { kind: "bond", spell: "communalDarkvision" } } as const;
  const trial = mage.cast({ ...communal, split: { a: 1800, b: 3000 } });
  expect(trial.effects.map(e => e.remaining)).toEqual([1800,3000]);
  expect(elapse(trial,1800).effects).toEqual([{ ...trial.effects[1]!, remaining: 1200 }]);
  expect(mage.cast({ ...communal, split: { a: 1800, b: 3600 } })).toMatchObject({ available: false, costs: [], effects: [] });
  const cast = mage.cast({ instance: "fast", via: { kind: "bond", spell: "haste" }, targets: ["a","b"] });
  expect(cast.effects).toHaveLength(1);
  const original = [...trial.effects,...cast.effects];
  const revision = applyEffects(original,[{ ...cast.effects[0]!, instance: "new", targets: ["a"] }]);
  expect(revision.find(e => e.instance === "fast")!.targets).toEqual(["b"]);
  expect(original[2]!.targets).toEqual(["a","b"]);
  expect(revision).toHaveLength(4);
});

// Core Rulebook, Preparing Wizard Spells. A full daily allotment takes a full hour.
test("D4 the whole spell load and the final uninterrupted hour matter", () => {
  const mage = caster(wizard);
  const picks = mage.slots.map(slot => ({ id: slot.id, slots: [slot.id],
    spell: ["light","protectionFromEvil","scorchingRay"][slot.level]! }));
  expect(mage.prepare(picks,{ ...day, minutes: 59 }).proposed).toBeUndefined();
  expect(mage.prepare(picks,day).proposed!.preparations).toHaveLength(9);
  const interrupted = { ...day, rest: { minutes: 540, interruptions: 1, uninterrupted: 59 } };
  expect(mage.prepare(picks,interrupted).proposed).toBeUndefined();
  expect(mage.prepare(picks,{ ...interrupted, rest: { ...interrupted.rest, uninterrupted: 60 } }).reasons).toEqual([]);
});

// Magic Items, Saving Throws Against Magic Item Powers. Minimum Intelligence 11 gives +0.
test("item DC does not inherit the reader's Intelligence", () => {
  const item: SpellItem = { kind: "wand", spell: "protectionFromEvil", casterLevel: 1, tradition: "Wizard", id: "w", charges: 1 };
  const result = caster(wizard).cast({ instance: "ward", via: { kind: "item", item }, targets: ["pc"] });
  expect(result).toMatchObject({ available: true, dc: 11, duration: 10, casterLevel: 1 });
});

// Arcane Bond, Wizard. Previewing a bond change must also change the available casts.
test("a build's selected familiar takes precedence over stale caster data", () => {
  const api = createSimulator(buildRulesPackage({ revision: "build", powers: corePowers,
    spells: coreSpells, progression: coreProgression }));
  const build = { scores: { ...hero.scores, aSTR: 10, aDEX: 10, aCON: 10 }, speed: 30,
    levels: [{ class: "Wizard", choices: { bond: ["familiar"], school: ["universalist"] } }] };
  const mage = api.spells({ build, entries: [] },wizard);
  expect(mage.cast({ instance: "ward", via: { kind: "bond", spell: "protectionFromEvil" }, targets: ["pc"] }).available).toBe(false);
});

// Public package invariants. Missing definitions and invalid scales cannot be played offline.
test("validate linked adjustments and spell scaling at build time", () => {
  const spec = { revision: "bad" };
  expect(() => buildRulesPackage({ ...spec, spells: { slow: { ...coreSpells.slow!, rule: "missing" } } })).toThrow("missing");
  expect(() => buildRulesPackage({ ...spec, spells: { haste: { ...coreSpells.haste!, ticksPerLevel: 0 } } })).toThrow("scale");
});

// Core Rulebook, Prepared Spell Retention. An unused preparation remains
// even without access to the book. Only daily study permits abandonment.
test("daily study keeps unused spells unless explicitly replaced or abandoned", () => {
  const empty = caster({ ...wizard, books: [], preparations: [protection, { id: "mist", spell: "obscuringMist",
    slots: ["1:2"], spent: true }] });
  const memory = { id: "read", spell: "readMagic", slots: ["0:1"] };
  expect(empty.prepare([memory],day).proposed!.preparations).toEqual([protection,memory]);
  expect(empty.prepare([],{ ...day, abandon: ["ward"] }).proposed!.preparations).toEqual([]);
  expect(empty.prepare([memory],{ ...later, abandon: ["ward"] }).proposed).toBeUndefined();
  const domain = { ...cleric.preparations[1]!, slots: ["2:domain"] };
  // Core Rulebook, Spell Slots. A higher slot does not raise the spell level.
  const higher = caster({ ...cleric, preparations: [domain] },3);
  expect(higher.cast({ ...prepared, via: { kind: "prepared", id: domain.id } }))
    .toMatchObject({ available: true, baseLevel: 1, occupiedLevel: 2, dc: 13 });
});

// Core Rulebook, Glossary, Temporary and Permanent Bonuses. The current
// modifier affects checks and DCs. The daily capacity uses lasting scores.
test("temporary ability effects change DCs but only lasting bonuses add daily capacity", () => {
  const boost = adjustment({ id: "pFocus", name: "Focus", effects: [
    add(abilityScore("INT"), enhancement(4)), add(abilityScore("WIS"), enhancement(4)),
    add(abilityScore("CHA"), enhancement(4)),
  ] });
  const api = createSimulator(buildRulesPackage({ revision: "boost", spells: coreSpells, powers: corePowers },boost));
  const input = { character: { ...hero, classes: { Wizard: 5, Cleric: 3 } }, entries: [{ id: boost.id }] };
  const mage = api.spells(input,wizard), priest = api.spells(input,cleric);
  expect(mage.daily).toEqual([4,4,3,2]);
  expect(mage.cast(prepared)).toMatchObject({ dc: 16, concentration: 10 });
  expect(priest.channel("damage")).toMatchObject({ maximum: 5, dc: 15 });
  expect(priest.domainPower("air").maximum).toBe(5);
  const capacityScores = { aINT: 20, aWIS: 18, aCHA: 18 };
  expect(api.spells(input,{ ...wizard, capacityScores }).daily).toEqual([4,5,3,2]);
  expect(api.spells(input,{ ...cleric, capacityScores }).channel("damage")).toMatchObject({ maximum: 7, dc: 15 });
  expect(api.spells(input,{ ...cleric, capacityScores }).domainPower("air").maximum).toBe(7);
});

// Missing facts must never approve a cast or a channel based on a dropped effect.
test("unknown casting scores block only dependent actions", () => {
  const boost = adjustment({ id: "pLevels", name: "Levels", effects: [
    add(abilityScore("INT"), characterLevel), add(abilityScore("CHA"), characterLevel),
  ] });
  const api = createSimulator(buildRulesPackage({ revision: "boost", spells: coreSpells },boost));
  const input = { character: hero, entries: [{ id: boost.id }] };
  const result = api.spells(input,wizard).cast(prepared);
  expect(result.available).toBe(false);
  expect(result.dc).toBeUndefined();
  expect(result.costs).toEqual([]);
  const divine = api.spells(input,cleric);
  expect(divine.channel("damage").costs).toEqual([]);
  expect(divine.cast(prepared).available).toBe(true);
});

// Core Rulebook, Wizard, Spellbooks and Arcane Bond. Initial selections
// use starting Intelligence and the object respects opposition schools.
test("initial wizard choices precede ability increases, and a specialist must choose opposition", () => {
  const api = createSimulator(buildRulesPackage({ revision: "level", spells: coreSpells, progression: coreProgression }));
  const levels = Array.from({ length: 8 },(_,i) => ({ class: "Wizard", roll: 3,
    ...((i === 3 || i === 7) && { increase: "aINT" as const }) }));
  const build = { scores: { ...hero.scores, aDEX: 10, aCON: 10, aSTR: 10 }, speed: 30, levels };
  const mage = api.spells({ build, entries: [] }, { ...wizard, school: "evocation" });
  expect(mage.free!.firstLevel).toBe(6);
  expect(mage.cast({ instance: "spell", via: { kind: "bond", spell: "arcaneEye" }, targets: ["pc"] }).reasons)
    .toContain("Choose two distinct opposition schools");
});

// Core Rulebook, Wizard, Spellbooks. Joining the class later uses the
// Intelligence score at the first Wizard level, including prior increases.
test("starting Intelligence follows class entry and permits a supplied historical value", () => {
  const api = createSimulator(buildRulesPackage({ revision: "later", spells: coreSpells, progression: coreProgression }));
  const build = { scores: { ...hero.scores, aINT: 15, aSTR: 10, aDEX: 10, aCON: 10 }, speed: 30,
    levels: [...Array.from({ length: 3 },() => ({ class: "Fighter", roll: 5 })),
      { class: "Fighter", roll: 5, increase: "aINT" as const }, { class: "Wizard", roll: 4 }] };
  expect(api.spells({ build, entries: [] },wizard).free!.firstLevel).toBe(6);
  expect(api.spells({ build, entries: [] },{ ...wizard, startingIntelligence: 18 }).free!.firstLevel).toBe(7);
});

// A legacy single-actor timeline has no actor field. The preparation's
// source ID belongs to the class and must never be treated as a target ID.
test("an unscoped pending cast occupies the current character", () => {
  const start = caster(wizard,8).cast({ instance: "eye", via: { kind: "bond", spell: "arcaneEye" }, targets: ["pc"] });
  expect(guidance(start,"pc").some(action => action.available)).toBe(false);
});
