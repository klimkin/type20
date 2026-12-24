import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import gear from "../examples/gear";
import { hero } from "../test/simulation/expressions";
import { script } from "../test/simulation/script";
import { parseXml } from "../tools/xml";

const catalog = parseXml(compile(gear));
const item = (id: string) => catalog.one("thing", { id });

test("only worn clothing contributes to the single cold-weather note", () => {
  const coat = item("gT20Cold"), furs = item("gT20Furs");
  const base = Number(coat.one("fieldval", { field: "trkMax" }).attr("value"));
  const apply = [coat, furs].map(item => {
    const event = item.one("eval", { phase: "PostLevel" });
    return { item, priority: Number(event.attr("priority")), run: script(event.text) };
  }).sort((a,b) => a.priority - b.priority);
  for (const [wearCoat, wearFurs, total] of [[0,0,0],[0,1,2],[1,0,5],[1,1,7]] as const) {
    const h = hero();
    const notes: { target: string; text: string; source: string }[] = [];
    const fields = { name: coat.attr("name"), id: coat.attr("replaces"), trkMax: base, gIsEquip: wearCoat };
    h.equipment.push({ fields: { ...fields, gIsEquip: 0 }, tags: [] }, { fields, tags: [] });
    const furFields = { name: furs.attr("name"), gIsEquip: wearFurs };
    for (const step of apply) step.run(step.item === coat ? fields : furFields, { hero: h, notes });
    expect(notes).toEqual(total ? [{
      target: "svFort", text: "+" + total + " circumstance bonus vs. cold weather",
      source: (wearCoat ? coat : furs).attr("name"),
    }] : []);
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
  expect(cape.one("fieldval", { field: "trkMax" }).attr("value")).toBe("1");
  expect(spell.one("assignval", { field: "trkMax" }).attr("value")).toBe("1");
  expect(cape.one("tag", { group: "Usage" }).attr("tag")).toBe("Day");
  expect(spell.one("autotag", { group: "Usage" }).attr("tag")).toBe("Day");
  expect(spell.one("autotag", { group: "Helper" }).attr("tag")).toBe("ItemSpell");
});
