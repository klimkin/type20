import { expect, test } from "bun:test";
import { createSimulator, damage, recover, type Character, type Item, type Request } from "type20/simulator";
import { buildCatalog } from "type20/simulator/build";
import probes from "../diagnostics/companion-effects";
import harrowing from "../rules/harrowing";

const engine = createSimulator(buildCatalog("combat", probes, harrowing));
const character: Character = { scores: { aSTR: 18, aDEX: 16, aCON: 10, aWIS: 10 }, bab: 7,
  saves: { svFort: 0, svRef: 0, svWill: 0 }, initiative: 0, speed: 30, concentration: 0,
  skills: { skClimb: { base: 0, ability: "aSTR" } } };
const armor: Item = { id: "armor", instance: "mail", weight: 30, location: "equipped",
  defense: { kind: "medium", bonus: 4, maxDex: 2, checkPenalty: -3, failure: 25, proficient: true } };
const shield: Item = { id: "shield", instance: "guard", weight: 10, location: "equipped",
  defense: { kind: "shield", bonus: 2, checkPenalty: -2, failure: 15, proficient: false } };
const sword: Item = { id: "longsword", instance: "blade", weight: 4, location: "equipped",
  weapon: { grip: "one", critical: 2, dice: 1, sides: 8, proficient: true } };
const request = (...items: Item[]): Request => ({ character, entries: [], equipment: { size: "medium", items } });

// Core Rulebook, Armor and Shields, Encumbrance Effects, CMB and CMD. Synthetic armor from C1.
test("C1 worn defenses, stowing, penalties, Dexterity cap, load and movement", () => {
  const result = engine.evaluate(request(armor, shield));
  const values = (r: typeof result) => ["ac","touch","flatFooted","speed","skClimb","cmb","cmd"].map(k => r.totals[k]!.value);
  expect(values(result)).toEqual([18,12,16,20,-1,9,24]);
  expect(result.gear).toMatchObject({ checkPenalty: -5, failure: 40, attackPenalty: -2, lost: -1, capSource: "mail" });
  expect(result.totals.ac!.sources.find(s => s.target === "dexCap")!.applied).toBe(-1);
  const stowed = engine.evaluate(request(armor, { ...shield, location: "stowed" }));
  expect(values(stowed)).toEqual([16,12,14,20,1,11,24]);
  expect(stowed.gear!.weight).toBe(40);
  const heavy = engine.evaluate(request(armor, { id: "ore", instance: "pack", weight: 180, location: "stowed" }));
  expect(heavy.gear).toMatchObject({ load: "heavy", maxDex: 1, checkPenalty: -6 });
  expect(heavy.totals.ac!.value).toBe(15);
  const ward = engine.evaluate({ ...request({ ...armor, defense: { ...armor.defense!, bonus: 2 } }),
    entries: [{ id: "pT20Mage" }] });
  expect(ward.totals.ac!.value).toBe(16);
  expect(ward.totals.ac!.sources.find(s => s.instance === "mail" && s.field === "tACArmor")!.suppressedBy).toBe("pT20Mage");
});

// Core Rulebook, Longsword, Full Attack, Two-Weapon Fighting and Ammunition.
test("C2 weapon use separates grip, off hand, ranged attacks and ammunition", () => {
  const strike = { weapon: "blade", mode: "full" } as const;
  const hits = engine.attack(request(sword), strike);
  expect(hits.rows.map(r => r.attack)).toEqual([11,6]);
  expect(hits.rows[0]).toMatchObject({ dice: 1, sides: 8, bonus: 4 });
  const two = { ...strike, mode: "twoHanded" } as const;
  expect(engine.attack(request(sword), two).rows[0]!.bonus).toBe(6);
  expect(engine.attack(request(sword, shield), two).available).toBe(false);
  const knife: Item = { ...sword, instance: "knife", weapon: { ...sword.weapon!, grip: "light", sides: 4 } };
  expect(engine.attack(request(sword, knife), { ...strike, mode: "twoWeapon", offHand: "knife",
    twoWeaponFighting: true }).rows.map(r => [r.attack,r.bonus])).toEqual([[9,4],[4,4],[9,2]]);
  const bow: Item = { ...sword, weapon: { ...sword.weapon!, ranged: true, grip: "two", ammunition: "arrow" } };
  const ranged = request(bow, { id: "arrow", instance: "quiver", weight: 0.1, quantity: 5, location: "stowed" });
  const shots = { ...strike, ammunition: "quiver" };
  expect(engine.attack(ranged, shots).costs).toEqual([]);
  expect(engine.attack(ranged, shots).rows.map(r => r.attack)).toEqual([10,5]);
  expect(engine.attack(ranged, { ...shots, use: true }).costs).toEqual([{ instance: "quiver", before: 5, after: 3 }]);
});

// Core Rogue, Sneak Attack, Trapfinding, Evasion and Uncanny Dodge.
test("C3 precision dice are conditional and never multiplied by a critical", () => {
  const rogue = { ...request(sword), character: { ...character, classes: { Rogue: 3 } } } as Request;
  const hit = { weapon: "blade", mode: "single", critical: true } as const;
  expect(engine.attack(rogue, hit).decisions).toHaveLength(1);
  for (const precisionEligible of [false,true])
    expect(engine.attack(rogue, { ...hit, precisionEligible }).rows[0]).toMatchObject({
      dice: 2, sides: 8, bonus: 8, precisionDice: precisionEligible ? 2 : 0, precisionSides: 6 });
  expect(engine.evaluate(rogue).defenses).toMatchObject({ trapfinding: 1, evasion: true, uncannyDodge: false });
  const trained = engine.evaluate({ character: { ...character, classes: { Rogue: 4 } },
    equipment: { size: "medium", items: [armor] }, entries: [] });
  expect(trained.defenses).toMatchObject({ trapfinding: 2, evasion: false, uncannyDodge: true });
  expect(trained.totals.flatFooted!.value).toBe(16);
});

// Core Rulebook, Protection from Energy, Damage Reduction, Injury and Death.
test("C4 absorb, expire and propose the wound without touching unrelated effects", () => {
  const health = { hp: 40, maximum: 40, constitution: 12 };
  const cold = { instance: "cold", kind: "resistance", energy: "cold", amount: 5 } as const;
  const ward = { instance: "fire", kind: "protection", energy: "fire", remaining: 12 } as const;
  const hit = damage(health, [ward,cold], { amount: 17, energy: "fire" });
  expect(hit).toMatchObject({ health: { hp: 35 }, expired: ["fire"], effects: [cold] });
  expect([health.hp,ward.remaining]).toEqual([40,12]);
  expect(damage({ ...health, temporary: 3 }, [cold], { amount: 10, energy: "cold" }).health.hp).toBe(38);
  const dr = { instance: "hide", kind: "reduction", amount: 5, bypass: "silver" } as const;
  expect(damage(health,[dr],{ amount: 10, nonlethal: true }).health.nonlethal).toBe(5);
  const wound = damage(health,[dr],{ amount: 42, properties: ["silver"] });
  expect(wound.condition).toBe("dying");
  expect(recover(wound.health, "stabilize").condition).toBe("stable");
  expect(recover(wound.health, "failedCheck").health.hp).toBe(-3);
});

// rules/harrowing.ts and docs/simulator.md, Harrowing controls. Seven +1,
// one +2 and one penalty. One of the seven uses has already been spent.
test("C5 reload saved grants and spending through the real tracker scripts", () => {
  const Notes = "P1711" + "0".repeat(15) + "R".repeat(12) + "1" + "0".repeat(11);
  const input = { character, entries: [{ id: "pT20Harrow", fields: { Notes } }] };
  const result = engine.evaluate(input);
  expect(result.diagnostics).toEqual([]);
  expect(result.entries.pT20Harrow!.Notes).toBe(Notes);
  expect(result.entries["pT20Harrow/T20HaUse/1"]!.livename).toContain("(6/7)");
  expect(engine.evaluate(JSON.parse(JSON.stringify(input)))).toEqual(result);
});

// Shared pool contract. Rest replenishes only explicitly eligible pools.
test("C5 spend through either source and restore through the other", () => {
  const input = { ...request({ id: "potion", instance: "vial", weight: 1, location: "consumed" }),
    entries: [{ id: "pT20Mage" },{ id: "pT20Shld" }],
    controls: ["pT20Mage","pT20Shld"].map(instance => ({ instance, pool: "gear", cost: 1 })),
    resources: [{ id: "gear", spent: 0, maximum: 1 }, { id: "day", spent: 1, maximum: 1, recovery: "rest" as const }] };
  const spent = engine.resolve(input, "pT20Mage").change!;
  const used = { ...input, resources: input.resources.map(p => p.id === spent.pool ? { ...p, spent: spent.after } : p) };
  expect(engine.evaluate(used).actions.map(a => a.remaining)).toEqual([0,0]);
  expect(engine.resolve(used, "pT20Shld", "restore").change!.after).toBe(0);
  expect(engine.evaluate(input).actions.map(a => a.remaining)).toEqual([1,1]);
  expect(engine.rest(used).changes).toEqual([{ pool: "day", before: 1, after: 0 }]);
  expect(engine.evaluate(used).gear!.weight).toBe(0);
});
