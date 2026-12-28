import { expect, test } from "bun:test";
import { program as p } from "type20/core";
import { compile } from "type20/herolab";
import { adjustment, catalog, creatureTypes, innate, monster } from "type20/pf1";
import patrol from "../examples/river-patrol";
import { parseXml } from "../tools/xml";
import { adjustments } from "./simulation/adjustments";
import { schedule } from "./simulation/schedule";
import { hero, type Options, type PickState } from "./simulation/expressions";

const document = parseXml(compile(patrol));
const telekinesis = document.one("thing", { id: "pPatLift" });
const thrust = document.one("thing", { id: "wPatStone" });
const apply = schedule([telekinesis], document.all("thing").map(t => "DescInfo." + t.attr("id")));
const affected = ["manBullRus", "manDisarm", "manGrapple", "manTrip"];

function run({ level = 9, bab = 6, strength = 10, size = 0, active = 1, attribute = true, source }: {
  level?: number; bab?: number; strength?: number; size?: number; active?: number; attribute?: boolean; source?: PickState;
} = {}) {
  const h = hero();
  h.sheet.tManSize = size;
  h.maneuvers = [...affected, "manOverrun"].map(id => ({ fields: { id, name: id, livename: id }, tags: [] }));
  const attack: PickState = { fields: { id: "wPatStone", wSizeMod: -size, wFixRanDam: "1d6" }, tags: ["wType.B"] };
  const other: PickState = { fields: { id: "wOther", wSizeMod: -size, wFixRanDam: "1d8" }, tags: ["wType.S"] };
  h.weapons.push(attack, other, ...(source ? [source] : []));
  const extraDamage: NonNullable<Options["extraDamage"]> = [];
  const options: Options = { hero: h, bab, extraDamage,
    ...(attribute ? { chosen: { fields: { id: "aCHA" }, tags: ["RanAttOver.aCHA", "CMBOver.aCHA"] } } : {}),
    ...(source ? { menus: { pChosen2: source.fields }, menuTags: { pChosen2: source.tags } } : {}),
  };
  const fields = { pIsOn: active, pAdjust: level };
  for (const job of apply) job.evaluate(fields, options);
  const strengthModifier = Math.floor((strength - 10) / 2);
  const maneuvers = h.maneuvers.map(pick => {
    const modifier = pick.tags.includes("CMBOver.aCHA") ? 4 : strengthModifier;
    const changes = Object.values(h.bonuses[String(pick.fields.id)] ?? {}).reduce((sum, value) => sum + value, 0);
    return bab + size + modifier + changes;
  });
  return { h, attack, other, extraDamage, maneuvers };
}

test("Telekinesis substitutes caster level and Charisma and excludes Strength and size (rule text)", () => {
  for (const strength of [10, 20]) for (const size of [0, 1]) {
    const result = run({ strength, size });
    expect(result.maneuvers.slice(0, 4)).toEqual([13, 13, 13, 13]);
    expect(result.maneuvers[4]).toBe(6 + size + (strength - 10) / 2);
    for (const maneuver of result.h.maneuvers.slice(0, 4)) {
      expect(maneuver.tags).toContain("CMBOver.aCHA");
      expect(maneuver.fields.livename).toBe("Telekinetic " + maneuver.fields.name);
    }
    expect(result.h.maneuvers[4]!.tags).toEqual([]);
    expect(result.other).toEqual({ fields: { id: "wOther", wSizeMod: -size, wFixRanDam: "1d8" }, tags: ["wType.S"] });
  }
});

test("Telekinesis adds, leaves or subtracts the caster-level difference (rule text)", () => {
  for (const [level, size, expected] of [[9, 1, 2], [7, 1, 0], [3, 1, -4]] as const) {
    const result = run({ level, size });
    for (const id of affected) {
      const changes = Object.values(result.h.bonuses[id] ?? {}).reduce((sum, value) => sum + value, 0);
      expect(changes).toBe(expected);
    }
    expect(result.maneuvers.slice(0, 4)).toEqual(Array(4).fill(level + 4));
  }
});

test("Violent thrust caps the objects at fifteen and uses Charisma for its attack (rule text)", () => {
  for (const [level, count] of [[9, 9], [15, 15], [20, 15]] as const) {
    const result = run({ level, strength: 20, size: 1 });
    expect(result.extraDamage).toEqual([{ target: "wPatStone", text: " x " + count, type: "" }]);
    expect(result.attack.tags).toContain("RanAttOver.aCHA");
    expect(result.attack.fields.wSizeMod).toBe(0);
    // BAB 6 and Charisma 18 give +10; the weapon's native tags exclude Strength damage.
    expect(6 + (result.attack.tags.includes("RanAttOver.aCHA") ? 4 : 0) + Number(result.attack.fields.wSizeMod)).toBe(10);
  }
  expect(thrust.one("tag", { group: "wMaxStrBon" }).attr("tag")).toBe("0");
  expect(thrust.one("tag", { group: "wMaxStrPen" }).attr("tag")).toBe("0");
});

test("a chosen source weapon supplies damage dice and types while criticals stay fixed (rule text)", () => {
  const source: PickState = { fields: { id: "wMorning", "wDamNoATbl[0]": "1d8+3+1d6" }, tags: ["wType.P", "wType.S"] };
  const result = run({ source });
  expect(result.attack.fields.wFixRanDam).toBe("1d8+3+1d6");
  expect(result.attack.tags.filter(tag => tag.startsWith("wType."))).toEqual(["wType.P", "wType.S"]);
  expect(source).toEqual({ fields: { id: "wMorning", "wDamNoATbl[0]": "1d8+3+1d6" }, tags: ["wType.P", "wType.S"] });
  expect(thrust.one("tag", { group: "wCritMin" }).attr("tag")).toBe("20");
  expect(thrust.one("tag", { group: "wCritMult" }).attr("tag")).toBe("2");
});

test("Telekinesis leaves weapons and maneuvers unchanged while switched off (rule text)", () => {
  for (const source of [undefined, { fields: { id: "wSource", "wDamNoATbl[0]": "2d6" }, tags: ["wType.P"] }]) {
    const result = run({ active: 0, strength: 20, size: 1, ...(source && { source }) });
    expect(result.maneuvers).toEqual(Array(5).fill(12));
    expect(result.extraDamage).toEqual([]);
    expect(result.attack).toEqual({ fields: { id: "wPatStone", wSizeMod: -1, wFixRanDam: "1d6" }, tags: ["wType.B"] });
  }
});

test("unselected menus preserve native ability and damage choices (docs/catalogs.md)", () => {
  const result = run({ attribute: false, strength: 20 });
  expect(result.maneuvers.slice(0, 4)).toEqual([14, 14, 14, 14]);
  expect(result.attack.tags).not.toContain("RanAttOver.aCHA");
  expect(result.attack.fields.wFixRanDam).toBe("1d6");
  expect(result.attack.tags.filter(tag => tag.startsWith("wType."))).toEqual(["wType.B"]);
});

test("one wing and one bite keep dice-text tags and native roles (docs/native-race.md, Pathfinder natural attacks)", () => {
  const rule = monster({ id: "rTwoAttacks", name: "Two attacks", size: "medium", type: creatureTypes.animal,
    alignment: "N", role: "combat", pickName: "Two attacks", environment: "Any", organization: "Any", treasure: "None",
    hitDice: 1, hp: 1, challenge: 1, modifiers: {},
    grants: [innate.attack({ kind: "wings", damage: "1d4" }), innate.attack({ kind: "bite", damage: "1d8" })] });
  const record = parseXml(compile(catalog({ name: "Natural attacks", records: [rule] }))).one("thing");
  const attacks = record.all("bootstrap");
  expect(attacks.map(attack => attack.attr("thing"))).toEqual(["wWing", "wBite"]);
  expect(attacks.map(attack => attack.one("autotag", { group: "wMain" }).attr("tag"))).toEqual(["1d4", "1d8"]);
  for (const attack of attacks) {
    expect(attack.all("autotag").filter(tag => tag.attr("group") === "Value")).toEqual([]);
    expect(attack.all("autotag").filter(tag => tag.attr("group") === "Helper")).toEqual([]);
  }
});


test("focus primitives read and change only the focused weapon", () => {
  const rule = adjustment({ id: "pFocusOne", name: "Focus one", programs: [p.on("combat", [
    p.concentrate(p.child("wFocused")),
    p.when(p.present(p.tagValue(p.focus, "wType", "S")), [p.set(p.numberField("wSizeMod", p.focus), 2)]),
  ])] });
  const h = hero();
  h.weapons = [
    { fields: { id: "wOther", wSizeMod: 0 }, tags: ["wType.S"] },
    { fields: { id: "wFocused", wSizeMod: 0 }, tags: ["wType.S"] },
  ];
  adjustments(compile(rule))(rule.id, { pIsOn: 1 }, { hero: h });
  expect(h.weapons.map(weapon => weapon.fields.wSizeMod)).toEqual([0, 2]);
});
