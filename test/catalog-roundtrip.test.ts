import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import rules from "../examples/river-patrol";
import { hero, type Options } from "./simulation/expressions";
import { script } from "./simulation/script";
import { compareXml, parseXml } from "../tools/xml";

// River Patrol describes the benefit and the switch that controls each entry.
const patrol = parseXml(compile(rules));

test("Marsh handler adds the same Handle Animal note only while enabled", () => {
  const entry = patrol.one("thing", { id: "fPatHound" }).one("eval");
  const source = "Marsh handler";
  for (const disabled of [false,true]) {
    const notes: NonNullable<Options["notes"]> = [];
    const h = hero();
    script(entry.text)({ name: source, thingname: source }, {
      hero: h, notes, tags: disabled ? ["Helper.FtDisable"] : [],
    });
    expect(notes).toEqual(disabled ? [] : [{ target: "skHandleAn", text: "+10 racial to train marsh hounds", source }]);
    expect(h).toEqual(hero());
  }
});

test("the beacon mantle adds two dice to each positive channel only while worn", () => {
  const entry = patrol.one("thing", { id: "ioPatLight" }).one("eval");
  for (const gIsEquip of [0, 1]) {
    const h = hero();
    h.classAbilities = ["Pos", "Neg", "Pos"].map((kind, i) =>
      ({ fields: { abValue2: i + 1 }, tags: ["Helper.Channel" + kind] }));
    script(entry.text)({ gIsEquip }, { hero: h });
    expect(h.classAbilities.map(a => a.fields.abValue2)).toEqual(gIsEquip ? [3, 2, 5] : [1, 2, 3]);
  }
});

test("only a secondary or double weapon keeps the off-hand slot occupied", () => {
  const evaluate = script(patrol.one("thing", { id: "PatOffHand" }).one("eval").text);
  const offhand = "Hero.EquipOff";
  for (const tagged of [false,true]) for (const matches of [[],["wIs2nd"],["wIsDouble"],["wIsDouble","wIs2nd"]]) {
    const h = hero();
    if (tagged) h.tags.push(offhand);
    h.weapons = [
      { fields: { wIs2nd: 1 },tags: ["component.BaseNatWep"] },
      { fields: { wIs2nd: 0,wIsDouble: 0 },tags: [] },
      ...matches.map(field => ({ fields: { [field]: 1 },tags: [] })),
    ];
    let visits = 0;
    evaluate({},{ hero: h,onVisit: () => visits++ });
    expect(h.tags).toEqual(tagged && matches.length ? [offhand] : []);
    expect(visits).toBe(tagged && matches.length ? 1 : 0);
  }
});

// docs/import.md promises that rebuilding preserves data and script order.
// Use tiny documents so each failure isolates one way to change a rule.
const changes = [
  ["an extra grant", '<bootstrap thing="vision"/>', '<bootstrap thing="vision"/><bootstrap thing="vision"/>'],
  ["a different phase", '<eval phase="First"/>', '<eval phase="Final"/>'],
  ["a changed priority", '<eval priority="10"/>', '<eval priority="11"/>'],
  ["a changed amount", "<eval>x += 2</eval>", "<eval>x += 3</eval>"],
  ["a different channel", '<tag tag="ChannelPos"/>', '<tag tag="ChannelNeg"/>'],
  ["missing credit", "<fileinfo><info_author>River Guild</info_author></fileinfo>", ""],
  ["a different validation message", '<evalrule message="Select a skill"/>', '<evalrule message="Select two skills"/>'],
  ["a changed condition", "<evalrule>validif (x = 1)</evalrule>", "<evalrule>validif (x = 2)</evalrule>"],
  ["reordered checks", '<evalrule index="1"/><evalrule index="2"/>', '<evalrule index="2"/><evalrule index="1"/>'],
] as const;
for (const [reason, before, after] of changes) {
  test("catalog round trips reject " + reason, () => {
    const document = (body: string) => parseXml(`<document>${body}</document>`);
    const compare = (body: string) => compareXml(document(before), document(body), "catalog");
    expect(() => compare(before)).not.toThrow();
    expect(() => compare(after)).toThrow();
  });
}
