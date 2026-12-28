import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { catalog, checks, conferredChecks, luck } from "type20/pf1";
import foretell from "../rules/foretell";
import { parseXml } from "../tools/xml";
import { adjustments } from "./simulation/adjustments";
import { hero } from "./simulation/expressions";
import { pathfinder } from "./simulation/pathfinder";

const xml = compile(foretell);
const run = pathfinder(xml);

// Foretell (Su) affects attacks, saves, skill, ability and caster level
// checks. Initiative is a Dexterity check. Damage and ability scores stay put.
for (const [name, amount, note] of [
  ["Foretell: Ally", 2, "+2 luck to ability checks"],
  ["Foretell: Foe", -2, "-2 penalty to ability checks"],
] as const) {
  test(name + " applies only while enabled and leaves damage and concentration alone", () => {
    const record = parseXml(xml).one("thing", { name });
    const id = record.attr("id");
    expect(record.one("fieldval", { field: "pMinimum" }).attr("value")).toBe(String(amount));
    expect(record.one("fieldval", { field: "pMaximum" }).attr("value")).toBe(String(amount));
    const base = {
      skills: { skFly: { base: 4 }, skStealth: { base: 7 } },
      weapons: { sword: { attack: 5, damage: 3, attackAbility: null, damageAbility: null } },
    };
    const original = run(base);
    for (const pIsOn of [1, 0]) {
      const result = run(base, { id, fields: { pIsOn, pAdjust: amount } });
      const delta = pIsOn ? amount : 0;
      expect(result.scores).toEqual(original.scores);
      expect(result.totals).toEqual({ ...original.totals, Attack: delta, Initiative: delta,
        svFort: delta, svRef: delta, svWill: delta, skFly: 4 + delta, skStealth: 7 + delta });
      expect(result.weapons.sword).toEqual({ attack: 5 + delta, damage: 3 });
      expect(result.notes).toEqual(pIsOn ? ["aSTR","aDEX","aCON","aINT","aWIS","aCHA"]
        .map(target => ({ target, text: note, source: name })) : []);
    }
  });
}

// Foretell gives the allies luck, but the penalty to enemies has no type.
// A separate luck modifier competes with the ally bonus only.
test("Foretell modifies checks against spell resistance for every casting class", () => {
  const other = catalog({ name: "Other effects", records: [
    conferredChecks({ id: "pLucky", name: "Lucky", duration: "1 rd.", bonus: luck(3), targets: [checks.overcomeSpellResistance] }),
    conferredChecks({ id: "pUnlucky", name: "Unlucky", duration: "1 rd.", bonus: luck(-3), targets: [checks.overcomeSpellResistance] }),
  ] });
  const apply = adjustments(compile([foretell, other]));
  for (const [id, amount, otherId, combined] of [
    ["pT20FtlA", 2, "pLucky", 3], ["pT20FtlF", -2, "pUnlucky", -5],
  ] as const) {
    const h = hero();
    h.sheet = { Attack: 0, Initiative: 0, svAll: 0, AllSkills: 0 };
    h.casters = [5, 8].map(cOverSplRs => ({ fields: { cOverSplRs }, tags: [] }));
    const totals = () => h.casters.map(c => c.fields.cOverSplRs);
    apply(id, { pIsOn: 1, pAdjust: amount, thingname: id }, { hero: h, notes: [] });
    expect(totals()).toEqual([5 + amount, 8 + amount]);
    apply(otherId, { pIsOn: 1, pAdjust: Math.sign(amount) * 3 }, { hero: h });
    expect(totals()).toEqual([5 + combined, 8 + combined]);
  }
});
