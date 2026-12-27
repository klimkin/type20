import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { abilityModifier, add, against, catalog, checks, circumstance, gear, channelDice, wondrousItem } from "type20/pf1";
import gearExample from "../examples/gear";
import { hero } from "../test/simulation/expressions";
import { script } from "../test/simulation/script";
import { schedule } from "../test/simulation/schedule";
import { parseXml } from "../tools/xml";

const document = parseXml(compile(gearExample));
const item = (id: string) => document.one("thing", { id });

test("only worn clothing contributes to the single cold-weather note", () => {
  const coat = item("gT20Cold"), furs = item("gT20Furs");
  const base = Number(coat.one("fieldval", { field: "trkMax" }).attr("value"));
  const apply = schedule([coat, furs]);
  for (const [wearCoat, wearFurs, total] of [[0,0,0],[0,1,2],[1,0,5],[1,1,7]] as const) {
    const h = hero();
    const notes: { target: string; text: string; source: string }[] = [];
    const fields = { name: coat.attr("name"), id: coat.attr("replaces"), trkMax: base, gIsEquip: wearCoat };
    h.equipment.push({ fields: { ...fields, gIsEquip: 0 }, tags: [] }, { fields, tags: [] });
    const furFields = { name: furs.attr("name"), gIsEquip: wearFurs };
    for (const step of apply) step.evaluate(step.index === 0 ? fields : furFields, { hero: h, notes });
    expect(notes).toEqual(total ? [{
      target: "svFort", text: "+" + total + " circumstance bonus vs. cold weather",
      source: (wearCoat ? coat : furs).attr("name"),
    }] : []);
  }
});

test("ordinary situational gear shows the current modifier without changing the save", () => {
  const rule = gear({ id: "gFocus", name: "Charm", cost: 1, weight: 1,
    effects: [against("fear", add(checks.will, circumstance(abilityModifier("CHA"))))] });
  const xml = parseXml(compile(catalog({ name: "Ward", records: [rule] })));
  const steps = schedule([xml.one("thing")]);
  for (const gIsEquip of [0, 1]) for (const aCHA of [1, 4]) {
    const h = hero();
    const notes: { target: string; text: string; source: string }[] = [];
    for (const step of steps) step.evaluate({ name: "Charm", gIsEquip }, { hero: h, notes, modifiers: { aCHA } });
    expect(notes).toEqual(gIsEquip ? [{
      target: "svWill", text: "+" + aCHA + " circumstance bonus vs. fear", source: "Charm",
    }] : []);
    expect(h).toEqual(hero());
  }
});

test("a worn strength belt competes with existing enhancement bonuses", () => {
  const run = script(item("ioT20Belt").one("eval", { phase: "PreAttr" }).text);
  for (const [gIsEquip, previous, expected] of [[0,0,0],[1,0,2],[1,4,4]] as const) {
    const h = hero();
    h.bonuses.aSTR = { BonEnhance: previous };
    run({ gIsEquip }, { hero: h });
    expect(h.bonuses.aSTR.BonEnhance).toBe(expected);
  }
});

test("the cape and its granted spell share the same once-per-day limit", () => {
  const cape = item("ioT20Ghost"), spell = cape.one("bootstrap", { thing: "spSeeInv2" });
  expect(cape.one("tag", { group: "SpInfo" }).attr("tag")).toBe("spSeeInv3");
  expect(cape.one("fieldval", { field: "trkMax" }).attr("value")).toBe("1");
  expect(spell.one("assignval", { field: "trkMax" }).attr("value")).toBe("1");
  expect(cape.one("tag", { group: "Usage" }).attr("tag")).toBe("Day");
  expect(spell.one("autotag", { group: "Usage" }).attr("tag")).toBe("Day");
  expect(spell.one("autotag", { group: "Helper" }).attr("tag")).toBe("ItemSpell");
});

test("channel dice require both the worn item and its toggle", () => {
  const cloak = wondrousItem({ id: "ioFocus", name: "Focus", slot: "shoulders", toggle: true,
    effects: [channelDice("positive", 2), add(checks.will, 1)] });
  const xml = parseXml(compile(catalog({ name: "Faith", records: [cloak] })));
  const steps = schedule([xml.one("thing")]);
  for (const gIsEquip of [0, 1]) for (const abilActive of [0, 1]) {
    const h = hero();
    h.classAbilities = ["Pos", "Neg"].map(kind => ({ fields: { abValue2: 3 }, tags: ["Helper.Channel" + kind] }));
    for (const step of steps) step.evaluate({ gIsEquip, abilActive }, { hero: h });
    expect(h.classAbilities.map(a => a.fields.abValue2)).toEqual(gIsEquip && abilActive ? [5, 3] : [3, 3]);
  }
});
