import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { ability, activation, bonusOf, add, adjustment, checks, choose, hero, senses } from "type20/pf1";
import { creatureForm, polymorph } from "type20/custom-forms";
import { parseXml } from "../tools/xml";
import { script } from "./simulation/script";
import { adjustments } from "./simulation/adjustments";
import { hero as makeHero } from "./simulation/expressions";
import shapes from "../examples/twilight-forms";
import { styles } from "./fixtures/documents";
import { capAt, floorAt, join, multiply, naturalArmorBonus, set, signed, special } from "type20/pf1";

test("a rule cannot overwrite the natural armor granted by its selected form", () => {
  const bear = creatureForm({ id: "tBear", name: "Bear", size: "large", speed: 30, naturalArmor: 4 });
  const rule = { id: "pShift", name: "Shift", profiles: [bear] };
  expect(() => compile(adjustment({ ...rule, effects: [set(naturalArmorBonus, 1)] })))
    .toThrow(/sets natural armor to 1.*Bear adds 4 to natural armor.*assignment conflicts/);

  const run = adjustments(compile(adjustment({ ...rule, effects: [add(naturalArmorBonus, 1)] })));
  const h = makeHero();
  run(rule.id, { name: rule.name, pIsOn: 1 }, {
    hero: h, chosen: { fields: { id: bear.id, name: bear.name }, tags: ["Custom.pShift", "Custom.tBear"] },
  });
  expect(h.sheet.mNatural).toBe(5);
});

test("a form penalty stays separate from the additive natural armor field", () => {
  const form = creatureForm({ id: "tFrail", name: "Frail", size: "small", speed: 20, naturalArmor: -2 });
  const base = { id: "pShift", name: "Shift", profiles: [form] };
  for (const operation of [set, multiply, floorAt, capAt]) {
    const rule = adjustment({ ...base, effects: [operation(naturalArmorBonus, 1)] });
    expect(() => compile(rule)).toThrow(/Frail.*natural armor.*separately stored penalty/);
  }
  expect(() => compile(adjustment({ ...base, effects: [add(checks.will, naturalArmorBonus)] })))
    .toThrow(/additive field for natural armor.*penalty/);

  const run = adjustments(compile(adjustment({ ...base, effects: [add(naturalArmorBonus, 1)] })));
  const h = makeHero();
  run(base.id, { name: base.name, pIsOn: 1 }, {
    hero: h, chosen: { fields: { id: form.id, name: form.name }, tags: ["Custom.pShift", "Custom.tFrail"] },
  });
  expect(h.sheet.mNatural).toBe(1);
  expect(h.penalties.mNatural).toBe(-2);
});

test("shared markers cannot select an extra profile, even in another adjustment", () => {
  const shape = (id: string, profile: string) => adjustment({ id, name: id, profiles: [
    creatureForm({ id: profile, name: "Cat", size: "small", speed: 30, polymorph: true,
      attacks: [{ kind: "bite", damage: "1d4" }] }),
  ] });
  const cat = shape("pCat", "tCat");
  expect(() => compile([cat, shape("pFox", "tFox")])).not.toThrow();
  expect(() => compile(shape("pFox", "t20Poly"))).toThrow(/Duplicate Custom tag/i);
  const collision = adjustment({ id: "pOther", name: "Other", profiles: [creatureForm({ id: "T20pOly", name: "Other", size: "small", speed: 30 })] });
  for (const rules of [[cat, collision], [collision, cat]]) {
    expect(() => compile(rules)).toThrow(/Duplicate Custom tag/i);
  }
  expect(() => compile({ ...cat, exclusive: "tCat" })).toThrow(/Duplicate Custom tag/i);
});

test("a shape can grant independent movement, senses, defenses and named specials", () => {
  const echo = special("xEchoTest", "Echo", "Pinpoint moving objects.", join("Echo ", signed(bonusOf(checks.initiative))));
  const form = creatureForm({
    id: "tEcho", name: "Echo", size: "tiny", speed: 5, movement: { fly: 30 }, maneuver: "poor",
    attacks: [{ kind: "sting", damage: "1d2" }], grants: [echo], ranges: { blindsense: 20 },
    resistance: { fire: 10 }, vulnerable: ["cold"],
  });
  const xml = compile(adjustment({ id: styles.id, name: "Echoes", profiles: [form, { ...form, id: "tEcho2" }] }));
  expect(xml).toContain("herofield[tSize].value = -2");
  expect(xml).toContain("Maneuver.Poor");
  for (const id of ["xEchoTest", "wSting", "rBlindsen", "xDamRsFire", "xVulCold"]) {
    expect(xml).toContain(`bootstrap thing="${id}"`);
  }
  expect(xml.match(/thing id="xEchoTest"/g)).toHaveLength(1);
  expect(xml).toContain('field[livename].text = "Echo " & signed(hero.child[Initiative].field[Bonus].value)');
  expect(() => compile({ ...styles, grants: [echo, special("xEchoTest", "Other", "Other")] }))
    .toThrow("Conflicting special");
});

test("spell trample is a single special, while natural attacks can repeat", () => {
  const shape = { id: "tCat", name: "Cat", size: "large", speed: 30, polymorph: true } as const;
  const trample = { kind: "trample", damage: "1d6" } as const;
  for (const attacks of [[{ ...trample, count: 2 }], [trample, trample]])
    expect(() => creatureForm({ ...shape, attacks })).toThrow(/only one trample/);
  const profile = creatureForm({ ...shape, attacks: [
    { ...trample, count: 1 }, { kind: "claws", damage: "1d4", count: 4 },
  ] });
  const xml = compile(adjustment({ id: "pFourClaw", name: "Four claws", profiles: [profile] }));
  // Classic caps each claw pick at two attacks on a two-handed hero.
  expect(xml.match(/bootstrap thing="wClaw"/g)).toHaveLength(2);
});

test("trample scales with the signed Strength modifier", () => {
  const elephant = creatureForm({ id: "tElephant", name: "Elephant", size: "huge", speed: 40,
    polymorph: true, attacks: [{ kind: "trample", damage: "1d6" }] });
  const rule = adjustment({ id: "pShape", name: "Shape", profiles: [elephant] });
  const body = parseXml(compile(rule)).one("thing", { name: "Trample" }).one("eval").text;
  expect(body).toContain("#attrmod[aSTR]");
  const run = script(body);
  for (const [aSTR, bonus] of [[-1, "-2"], [3, "+4"]] as const) {
    const fields = { livename: "" };
    run(fields, { modifiers: { aSTR } });
    expect(fields.livename).toBe("Trample (1d6" + bonus + ", spell DC)");
  }
});

test("polymorph sizes ordinary armor from the selected creature form", () => {
  const profiles = [
    creatureForm({ id: "tBat", name: "Bat", size: "tiny", speed: 5 }),
    creatureForm({ id: "tBear", name: "Bear", size: "large", speed: 30 }),
  ];
  const rule = adjustment({ id: "pShift", name: "Shift", profiles, effects: polymorph() });
  expect(() => compile({ ...rule, effects: profiles[0]!.effects! })).toThrow(/creature size.*assignment conflicts/);
  const xml = compile(rule);
  expect(xml).toContain("#skillbonus[skDisguise] += 10");
  const run = adjustments(xml);
  for (const [id, size] of [["tBat", -2], ["tBear", 1]] as const) {
    const h = makeHero();
    h.sheet.tSize = 0;
    h.armor = ["EquipType.Armor", "thingid.mNatural"].map(tag => ({
      tags: [tag], fields: { gSize: -1, gSizeMod: 0, gWeight: 5 },
    }));
    run(rule.id, { name: "Shift", pIsOn: 1 }, {
      // Classic allows the exclusion filter even when no form grants attacks.
      hero: h, knownTags: ["Custom.t20Poly"],
      chosen: { fields: { id, name: id }, tags: ["Custom.pShift", "Custom." + id] },
    });
    expect(h.sheet.tSize).toBe(size);
    expect(h.sheet.skDisguise).toBe(10);
    expect(h.armor.map(item => item.fields.gSizeMod)).toEqual([size + 1, 0]);
  }
});

test("non-spell profiles share selection, conditions and linked grants", () => {
  const xml = compile(styles);
  expect(xml).toContain('component.SelectHelp &amp; Custom.pStyles');
  expect(xml).toContain("if (tagis[Custom.stQuick] <> 0) then\n  hero.child[Initiative].field[Bonus].value += 2");
  expect(xml).toContain("hero#Custom.stSharp");
  expect(xml).toContain("perform forward[Custom.?]");
  expect(xml).not.toContain("AdjSpell");
  expect(() => compile({ ...styles, inputs: [choose(hero.skills)] })).toThrow("selection menu");
  expect(() => compile({ ...styles, profiles: [] })).toThrow("Empty profile");
  expect(() => compile({ ...styles, profiles: [{ id: "pStyles", name: "Duplicate" }] })).toThrow("Duplicate");
  expect(() => creatureForm({ id: "x", name: "Invalid", size: "small", speed: -1 })).toThrow("movement speed");
});

test("large profile groups use bounded conditions and share grants across profiles", () => {
  const profiles = Array.from({ length: 300 }, (_, i) => ({
    id: "stance" + i, name: "Stance " + i, help: "Style " + i,
    effects: [add(checks.initiative, 2), add(checks.attack, 1), add(checks.initiative, 2)],
    grants: [senses.scent],
  }));
  const xml = compile(adjustment({ id: styles.id, name: "Styles", profiles, exclusive: "t20Stances" }));
  expect(xml.match(/bootstrap thing="xScent"/g)).toHaveLength(1);
  expect(xml.match(/hero\.child\[Initiative\]/g)).toHaveLength(2);
  expect(xml.match(/hero\.child\[Attack\]/g)).toHaveLength(1);
  expect(xml).toContain('description="Style 299"');
  expect(xml).toContain("hero.tagis[Custom.t20Stances]");
  expect(xml).not.toContain(" | hero#");
  expect(xml.match(/group="Custom" tag="tG\w+"/g)).toHaveLength(300);
});

test("a standalone form declares every custom tag needed by its natural attacks", () => {
  const form = creatureForm({ id: "tLynx", name: "Lynx", size: "small", speed: 30, polymorph: true,
    attacks: [{ kind: "bite", damage: "1d4" }, { kind: "claws", count: 2, damage: "1d3" }] });
  const rule = adjustment({ id: "pLynx", name: "Lynx shape", profiles: [form] });
  const entry = parseXml(compile(rule)).one("thing", { id: rule.id });
  const markers = entry.all("bootstrap").flatMap(grant => grant.all("autotag")).filter(t => t.attr("group") === "Custom");
  expect(markers).toHaveLength(2);
  for (const marker of markers) {
    const declared = entry.one("tag", { group: "Custom", tag: marker.attr("tag") });
    expect(declared.attr("name")).not.toBeEmpty();
  }
});

test("custom profiles share senses and specialize attack dice by form", () => {
  const xml = compile(shapes);
  expect(xml.match(/compset="SelectHelp"/g)).toHaveLength(4);
  expect(xml.match(/bootstrap thing="raLowLight"/g)).toHaveLength(1);
  expect(xml).toContain('phase="First" priority="50"');
  expect(xml).toContain('phase="First" priority="500"');
  expect(xml).toContain('phase="First" priority="1000"');
  expect(xml).toContain('uniqueness="useronce"');
  expect(xml).toMatch(/phase="PreLevel" priority="1000"[^]*?gWeight\]\.value = 0/);
  expect(xml).toMatch(/phase="First" priority="20000"[^]*?assign\[Helper\.PolyMelded\]/);
  expect(xml).not.toMatch(/arMaxDex|arArcFail|arArmorChk|Helper\.NoArmor/);
  expect(xml).toContain('group="wMain" tag="1d6_5"');
  expect(xml).toContain("!thingid.mNatural & !Ability.iWild");
});

import shift from "../examples/advanced/watch-editor";

test("a tracker can replace the entire form while retaining its controls and binding", () => {
  const xml = compile(shift);
  expect(xml).toContain('name="Shift supplies"');
  expect(xml).toContain("width = 340\nheight = 120");
  expect(xml).toContain("portal[inc0].left = 281");
  expect(xml).toContain("portal[dec0].left = 235");
  expect(xml).toContain('field[Notes].text = "P20R0"');
  expect(xml).not.toMatch(/Edit effects|One-use bonuses|portal\[edit\]/);
});

test("a child bonus requires an enabled parent with a selected profile", () => {
  const form = { id: "tBird", name: "Bird", effects: [add(checks.reflex, 1)] };
  for (const grant of [ability, activation]) {
    const child = grant({ id: "aBird", name: "Alert", effects: [add(checks.will, 3)] });
    const apply = adjustments(compile(adjustment({ id: "pWing", name: "Wing", profiles: [form], grants: [child] })));
    for (const pIsOn of [0, 1]) for (const selected of [false, true]) {
      const h = makeHero();
      const chosen = { fields: { id: form.id, name: form.name }, tags: ["Custom.pWing", "Custom.tBird"] };
      apply("pWing", { pIsOn, name: "Wing" }, { hero: h, ...(selected && { chosen }) },
        [{ id: child.id, fields: { abilActive: 1 } }]);
      expect(h.sheet.svWill ?? 0).toBe(pIsOn && selected ? 3 : 0);
      expect(h.sheet.svRef ?? 0).toBe(pIsOn && selected ? 1 : 0);
    }
  }
});
