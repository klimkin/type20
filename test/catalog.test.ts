import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { companion, compile } from "type20/herolab";
import { bonusItems } from "type20/bonus-items";
import {
  add, competence, pickOf, skillBonus,
  animalCompanion, animalTrick, casterLevelManeuvers, catalog, checks, conferredChecks, creatureSubtype, morale,
  abilityModifier, armorClass, dodge, scaling, deity, equipmentOccupancy, feat, inheritedTemplate, innate, monster, records, stance, thrownAttack, wondrousItem,
} from "type20/pf1";



import { script } from "./simulation/script";
import { hero } from "./simulation/expressions";
import { parseXml } from "../tools/xml";

const fixture = { id: "demo", name: "Demo" };
const generate = (...records: Parameters<typeof catalog>[0]["records"]) =>
  compile(catalog({ name: "Fixture", records }));

test("a different skill item controls its slot policy, price, limits and linked editor", () => {
  const spec = {
    name: "Accessories", author: "Test", procedures: { name: "testName", weight: "testWeight", warning: "testWarning" },
    slots: [{ slot: "feet", noun: "Shoes", weight: 2 }],
    items: [{
      ...fixture, target: "skill", min: 2, max: 8, required: "Pick a skill",
      form: { id: "Shoe", title: "Shoes", panel: "Fit", template: "Skills", defaultSlot: "feet", excludedSlots: [] },
      checkSlot: "testFit", affinity: { preferred: { skClimb: ["feet"] } },
      pricing: { base: 75, extra: 1.2, offSlot: 0.3 }, caster: { multiplier: 1, extra: 3 },
    }],
  } as const;
  const file = bonusItems(spec);
  const xml = compile(file);
  expect(xml).toContain('field[livename].text = "Shoes of "');
  expect(xml).toContain("field[usrIndex].value * field[usrIndex].value * 75");
  expect(xml).toContain("field[gCost].value += bc * 0.3");
  expect(xml).toContain("field[usrIndex].value > 8");
  expect(xml).not.toContain("usrChosen1");
  expect(compile(companion(file)!)).toContain('form="pShoe"');
  const first = spec.items[0];
  const other = { ...first, id: "other", form: { ...first.form, id: "Second" } };
  const shared = compile(bonusItems({ ...spec, items: [first,other] }));
  expect(shared.match(/<procedure id="testFit"/g)).toHaveLength(1);
  expect(shared.match(/call testFit/g)).toHaveLength(6);
  expect(() => bonusItems({ ...spec, items: [first, { ...other, affinity: {
    preferred: { skSwim: ["feet"] },
  } }] })).toThrow("Conflicting slot rules");
  expect(() => bonusItems({ ...spec, items: [{ ...first, pricing: { ...first.pricing, base: -1 } }] })).toThrow("pricing");
  expect(() => bonusItems({ ...spec, slots: [] })).toThrow("distinct item slots");
  expect(() => bonusItems({ ...spec, items: [{ ...spec.items[0], max: 1 }] })).toThrow("limits");
  expect(() => bonusItems({ ...spec, slots: [{ slot: "feet", noun: 'bad"' }] })).toThrow("Unsafe");
});

test("catalog fields, equipment timing and requirements vary independently", () => {
  const xml = generate(
    wondrousItem({ ...fixture, cost: 15, slot: "neck",
      effects: [add(skillBonus(pickOf(records.perception)), competence(3))],
      equipped: [{ channel: "negative", extraDice: 1 }],
    }),
    animalTrick({ id: "tJump", name: "Jump", dc: 12, requiresFeat: "fJump" }),
    deity({ id: "dT", name: "Test", alignment: "LE", symbol: "Y", nation: "T", portfolio: "Life",
      domains: ["cdLaw"], favoredWeapons: ["wDagger"] }),
    feat({ id: "fJump", name: "Jump", requirements: [{ message: "Needs elf", raceGroup: "Elf" }] }),
  );
  expect(xml).toContain("#competencebonus[hero.childfound[skPercep], 3]");
  expect(xml).toContain("Helper.ChannelNeg");
  expect(xml).toContain('phase="PostLevel" priority="19000" index="2"');
  expect(xml).toContain('field="triDC" value="12"');
  expect(xml).toContain('group="WepProf" tag="wDagger"');
  expect(xml).toContain("hero.tagis[RaceGroup.Elf]");
  // @ts-expect-error A racial ability is not a skill pick.
  wondrousItem({ ...fixture, slot: "neck", cost: 1, effects: [add(skillBonus(pickOf(records.pounce)), competence(1))] });
});

test("creature records retain repeated tags, hit dice scaling and level-indexed companion values", () => {
  const subtype = creatureSubtype({ ...fixture, requiresType: "tpAnimal", classSkills: [],
    grants: [innate.attack({ kind: "bite", damage: "1d8", role: "primary", twoHanded: true })],
    perHitDie: { innateSkills: ["skSwim"], resistanceBase: 5 } });
  const creature = { size: "medium", alignment: "NG", type: "tpAnimal", grants: [innate.regeneration("fire", 1)] } as const;
  const xml = generate(subtype, monster({
    ...creature, id: "rHawk", name: "Hawk", role: "Spell", pickName: "Hawk", environment: "Forest",
    organization: "Solitary", treasure: "None", hitDice: 3, hp: 15, challenge: 2, modifiers: { DEX: 4 },
    featCountAdjustment: -2, bonusLanguageCountAdjustment: 1,
  }), animalCompanion({ ...creature, id: "cPet", name: "Pet", hands: 0, classes: ["cHelpDrd"],
    byLevel: { 1: { DEX: 2 }, 4: { DEX: 4 } }, grants: [innate.advancement("xScent", 3)] }));
  expect(xml).toContain('field="rDEX" value="4"');
  expect(xml).toContain('field="rFeat" value="-2"');
  expect(xml).toContain('field="rLangBonus" value="1"');
  expect(xml).toContain('field="anDEX" index="3" value="4"');
  expect(xml).toContain("fieldval:anCompLev >= 3");
  expect(xml.match(/autotag group="Helper"/g)).toHaveLength(2);
  expect(xml).toContain("sr = 5 + #totallevelcount[]");
  expect(xml).toContain("#skillinnate[skSwim] += val");
  expect(() => innate.advancement("xScent", 0)).toThrow("level");
});

test("defense tiers, stance progression and check modifiers use the supplied values", () => {
  const xml = generate(
    inheritedTemplate({ ...fixture, page: 5, challenge: { fromHD: 2, increase: 2 }, summoning: "Test", grants: [],
      defenses: { reduction: { id: "xDR", tiers: [{ fromHD: 1, amount: 2 }, { fromHD: 8, amount: 4 }] }, saves: [{ target: checks.reflex, amount: 1 }] } }),
    stance({ id: "cOther", name: "Other", classId: "cHelpBbn", className: "Barbarian", category: "test",
      categoryName: "Test", activation: "Act", exclusiveGroup: "Trial", requiresState: "Test", duration: abilityModifier("STR", { minimum: 2 }),
      conflict: "One only", bonus: { target: armorClass, effect: dodge(scaling({ base: 3, everyLevels: 4 })) }, display: ["Receive ", " dodge"] }),
    conferredChecks({ id: "pOther", name: "Other", duration: "1 min.", bonus: morale(-3), targets: [checks.saves] }),
  );
  expect(xml).toContain("herofield[tHitDice].value < 8");
  expect(xml).toContain("hero.child[svRef].field[Bonus].value += 1");
  expect(xml).not.toContain("MinionSR");
  expect(xml).toContain("round(field[xTotalLev].value / 4,0,-1) + 3");
  expect(xml).toContain("hero.tagcount[Hero.Trial]");
  const other = parseXml(xml).one("thing", { id: "cOther" });
  expect(other.one("eval", { phase: "PostAttr" }).text).toContain("field[abDuration].value += maximum(#attrmod[aSTR],2)");
  expect(xml).toContain("hero.childfound[ArmorClass].field[tACDodge].value += field[abValue].value");
  expect(() => scaling({ base: 1, everyLevels: 0 })).toThrow("Invalid level interval");
  expect(xml).toContain("#applypenalty[PenMorale, hero.child[svAll], penalty]");
  expect(xml).not.toContain("tConcCheck");
});

test("a spell attack can target one maneuver and check off-hand occupancy independently", () => {
  const attack = thrownAttack({ ...fixture, damage: "d4", damageType: "P", critical: { minimum: 19, multiplier: 3 } });
  const xml = generate(attack, casterLevelManeuvers({ id: "pForce", name: "Force", attack, prefix: "Force ", maneuvers: ["manTrip"] }),
    equipmentOccupancy({ id: "mOccupy", name: "Held", slot: "EquipOff", occupiedBy: ["secondary"] }));
  expect(xml).toContain("hero.child[manTrip].assign[DescInfo.pForce]");
  expect(xml).toContain('group="wCritMin" tag="19"');
  expect(xml).toContain("fieldval:wIs2nd <> 0");
  expect(xml).not.toContain("wIsDouble");
  expect(xml).not.toContain("manGrapple");
});

