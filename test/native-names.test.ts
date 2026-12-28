import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { program as p } from "type20/core";
import { creatureForm } from "type20/custom-forms";
import * as pf from "type20/pf1";
import { movement } from "../src/pf1/race";
import { rangedSenses } from "../src/pf1/senses";
import { parseXml } from "../tools/xml";

const records = (...entries: Parameters<typeof pf.catalog>[0]["records"]) =>
  parseXml(compile(pf.catalog({ name: "Native names", records: entries })));

test("fighter group names map to the native Pathfinder group IDs", () => {
  // Installed Pathfinder 14.19 data.hlz, literal wFtrGroup tags; docs/native-name-verification.md.
  const expected = {
    axes: "Axes", bows: "Bows", close: "Close", crossbows: "Crossbows", double: "Double", firearms: "Firearms",
    flails: "Flails", hammers: "Hammers", heavyBlades: "BladeHeavy", lightBlades: "BladeLight", monk: "Monk",
    polearms: "PoleArms", spears: "Spears", thrown: "Thrown",
  } as const;
  for (const [name, id] of Object.entries(expected))
    expect(pf.fighterGroup(name as keyof typeof expected)).toEqual({ type: "weapon", group: "wFtrGroup", tag: id });
});

test("natural attack names grant the installed native weapon records", () => {
  // Installed Editor Thing export Type20-Editor-Things.htm and Type20-Thing-IDs.txt, Dec 22; all IDs checked independently.
  const expected = {
    bite: "wBite", claws: "wClaw", gore: "wGore", slam: "wSlam", "tail slap": "wTailSlap", hooves: "wHooves",
    talons: "wTalon", wings: "wWing", tentacles: "wTentacle", sting: "wSting", kick: "wKick", pincers: "wPincer",
    constrict: "wConstrict", rake: "wRake", trample: "wTrample", rend: "wRend", spikes: "wManSpike",
  } as const;
  for (const [name, id] of Object.entries(expected)) {
    const creature = pf.monster({ id: "rNative", name: "Native", role: "combat", pickName: "Native", alignment: "N",
      size: "medium", type: pf.creatureTypes.animal, hitDice: 1, hp: 5, challenge: 1, modifiers: {},
      environment: "Any", organization: "Solo", treasure: "None",
      grants: [pf.innate.attack({ kind: name as keyof typeof expected, damage: "1d4" })],
    });
    expect(records(creature).one("thing").one("bootstrap").attr("thing")).toBe(id);
  }
});

test("native equipment macros and energy types retain their installed names", () => {
  // Native data.hlz contains literal enhancementbonus and competencebonus calls.
  // All five xDamRs* IDs are independently present in the installed Editor Thing export.
  for (const [name, macro] of [["enhancement", "enhancementbonus"], ["competence", "competencebonus"]] as const) {
    const rule = pf.adjustment({ id: "pNative", name: "Native", programs: [p.on("checkModifiers", [p.bonus(name, p.child("svWill"), 2)])] });
    expect(/#(\w+)\[/.exec(parseXml(compile(rule)).one("thing").one("eval").text)?.[1]).toBe(macro);
  }
  // docs/native-name-verification.md: the other five types use fields, because their supposed native macros are rejected.
  for (const [name, field] of [["resistance", "svResist"], ["morale", "BonMorale"], ["insight", "BonInsight"], ["luck", "BonLuck"]] as const) {
    const rule = pf.adjustment({ id: "pNative", name: "Native", programs: [p.on("gear", [p.bonus(name, p.child("svWill"), 2)])] });
    const text = parseXml(compile(rule)).one("thing").one("eval").text;
    expect(text).toContain(`#applybonus[${field}, hero.child[svWill], 2]`);
  }
  const dodge = pf.adjustment({ id: "pNative", name: "Native", programs: [p.on("gear", [p.bonus("dodge", p.child("ArmorClass"), 2)])] });
  expect(parseXml(compile(dodge)).one("thing").one("eval").text).toContain("hero.child[ArmorClass].field[tACDodge].value += 2");
  for (const [name, id] of [["acid", "xDamRsAcid"], ["cold", "xDamRsCold"], ["electricity", "xDamRsElec"],
    ["fire", "xDamRsFire"], ["sonic", "xDamRsSoni"]] as const) {
    const rule = pf.adjustment({ id: "pEnergy", name: "Energy", grants: [pf.energyResistance(name, 5)] });
    expect(parseXml(compile(rule)).one("thing").one("bootstrap").attr("thing")).toBe(id);
  }
});

test("each creature form damage die resolves to the matching native damage label", () => {
  // Classic's live wMain tag IDs paired with the Armory labels in docs/native-name-verification.md.
  const dice = [
    ["1", "1_1"], ["1d2", "1d2_2"], ["1d3", "1d3_3"], ["1d4", "1d4_4"],
    ["1d6", "1d6_5"], ["1d8", "1d8_6"], ["1d10", "1d10_304"], ["1d12", "1d12_404"],
    ["2d4", "2d4_6"], ["2d6", "2d6_104"], ["2d8", "2d8_204"], ["2d10", "2d10_504"],
    ["3d6", "3d6_8"], ["3d8", "3d8_306"], ["4d6", "4d6_106"], ["4d8", "4d8_206"], ["6d6", "6d6_107"],
  ] as const;
  for (const [damage, tag] of dice) {
    const form = creatureForm({ id: "tNative", name: "Test form", size: "medium", speed: 30,
      attacks: [{ kind: "bite", damage }] });
    const rule = pf.adjustment({ id: "pNative", name: "Test dice", profiles: [form] });
    const bite = parseXml(compile(rule)).one("thing", { id: rule.id }).one("bootstrap", { thing: "wBite" });
    expect(bite.one("autotag", { group: "wMain" }).attr("tag"), damage).toBe(tag);
  }
});

test("ability types, kinds and value display styles map to the installed native tags", () => {
  // Installed data.hlz literal AbilType.*, SpecType.* and LvNameApp.* references; docs/native-name-verification.md.
  const types = { extraordinary: "Extra", supernatural: "Super", spellLike: "SpellLike" } as const;
  const kinds = { attack: "Attack", defense: "Defense", weakness: "Weakness", aura: "Aura", skill: "Skill",
    sense: "Sense", immunity: "Immune", movement: "Movement" } as const;
  const styles = { plain: "AppValue", signed: "SignAppVal" } as const;
  for (const [name, id] of Object.entries(types)) {
    const thing = records(pf.racialAbility({ id: "raNative", name: "Native", type: name as keyof typeof types })).one("thing");
    expect(thing.one("tag", { group: "AbilType" }).attr("tag")).toBe(id);
  }
  for (const [name, id] of Object.entries(kinds)) {
    const thing = records(pf.racialAbility({ id: "raNative", name: "Native", kind: name as keyof typeof kinds })).one("thing");
    expect(thing.one("tag", { group: "SpecType" }).attr("tag")).toBe(id);
  }
  for (const [name, id] of Object.entries(styles)) {
    const thing = records(pf.racialAbility({ id: "raNative", name: "Native", value: 2, showValue: name as keyof typeof styles })).one("thing");
    expect(thing.one("tag", { group: "LvNameApp" }).attr("tag")).toBe(id);
  }
});

test("movement, ranged senses and combat maneuvers map to the installed native records", () => {
  // Installed Editor Thing export and ID list, Dec 22; names verified against their record descriptions.
  expect(movement).toEqual({ climb: "xClimb", fly: "xFly", swim: "xSwim", burrow: "xBurrow" });
  const senses = { darkvision: "raDarkVis", blindsense: "rBlindsen", tremorsense: "xTremorsen", jet: "raJet" } as const;
  for (const [name, id] of Object.entries(senses)) expect(rangedSenses[name as keyof typeof senses](30).id).toBe(id);
  const maneuvers = { bullRush: "manBullRus", dirtyTrick: "manDirtTri", disarm: "manDisarm", drag: "manDrag", grapple: "manGrapple",
    overrun: "manOverrun", reposition: "manReposit", steal: "manSteal", sunder: "manSunder", trip: "manTrip" } as const;
  for (const [name, id] of Object.entries(maneuvers)) {
    const key = name as keyof typeof maneuvers;
    for (const stat of [pf.maneuverBonus(key), pf.maneuverDefense(key)]) {
      const xml = compile(pf.adjustment({ id: "pManeuver", name: "Trial", effects: [pf.add(stat, 1)] }));
      expect(xml).toContain("hero.child[" + id + "]");
    }
  }
});
