import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { add, adjustment, attackBonus, choose, creatureForm, hero, initiativeBonus, senses } from "type20/pf1";
import beasts from "./fixtures/forms";
import { join, normalizeSize, signed, special } from "type20/pf1";

const styles = adjustment({
  id: "pStyles", name: "Training styles",
  profiles: [
    { id: "stQuick", name: "Quick", effects: [add(initiativeBonus, 2)] },
    { id: "stSharp", name: "Sharp", effects: [add(attackBonus, 1)], grants: [senses.scent] },
  ],
});

test("a shape can grant independent movement, senses, defenses and named specials", () => {
  const echo = special("xEchoTest", "Echo", "Pinpoint moving objects.", join("Echo ", signed(initiativeBonus)));
  const form = creatureForm({
    id: "tEcho", name: "Echo", size: "tiny", speed: 5, movement: { fly: 30 }, maneuver: "poor",
    attacks: [{ kind: "sting", damage: "1d2" }], grants: [echo], ranges: { blindsense: 20 },
    resistance: { fire: 10 }, vulnerable: ["cold"],
  });
  const xml = compile({ ...styles, profiles: [form, { ...form, id: "tEcho2" }], effects: normalizeSize() });
  expect(xml).toContain("herofield[tSize].value = -4");
  expect(xml).toContain("hero.child[aCON].field[Penalty].value += -8");
  expect(xml).toContain("Maneuver.Poor");
  for (const id of ["xEchoTest", "wSting", "rBlindsen", "xDamRsFire", "xVulCold"]) {
    expect(xml).toContain(`bootstrap thing="${id}"`);
  }
  expect(xml.match(/thing id="xEchoTest"/g)).toHaveLength(1);
  expect(xml).toContain('field[livename].text = "Echo " & signed(hero.child[Initiative].field[Bonus].value)');
  expect(() => compile({ ...styles, grants: [echo, special("xEchoTest", "Other", "Other")] }))
    .toThrow("Conflicting special");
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
  expect(() => creatureForm({ id: "x", name: "Invalid", size: "small", speed: -1 })).toThrow("Negative");
});

test("large profile groups use bounded conditions and retain action order and repeated grants", () => {
  const profiles = Array.from({ length: 300 }, (_, i) => ({
    id: "stance" + i, name: "Stance " + i, help: "Style " + i,
    effects: [add(initiativeBonus, 2), add(attackBonus, 1), add(initiativeBonus, 2)],
    grants: [senses.scent, senses.scent],
  }));
  const xml = compile({ ...styles, profiles, exclusive: "t20Stances" });
  expect(xml.match(/bootstrap thing="xScent"/g)).toHaveLength(2);
  expect(xml.match(/hero\.child\[Initiative\]/g)).toHaveLength(2);
  expect(xml.match(/hero\.child\[Attack\]/g)).toHaveLength(1);
  expect(xml).toContain('description="Style 299"');
  expect(xml).toContain("hero.tagis[Custom.t20Stances]");
  expect(xml).not.toContain(" | hero#");
  expect(xml.match(/group="Custom" tag="tG\w+"/g)).toHaveLength(300);
});

test("four spell tiers grant shared senses once and specialize attack dice by form", async () => {
  for (const [index, beast] of beasts.entries()) {
    const xml = compile(beast);
    expect(xml.match(/compset="SelectHelp"/g)).toHaveLength(index + 2);
    expect(xml.match(/bootstrap thing="raLowLight"/g)).toHaveLength(1);
    expect(xml).toContain('phase="First" priority="50"');
    expect(xml).toContain('phase="First" priority="500"');
    expect(xml).toContain('phase="First" priority="1000"');
    expect(xml).toContain('uniqueness="useronce"');
    expect(xml).toMatch(/phase="PreLevel" priority="1000"[^]*?gWeight\]\.value = 0/);
    expect(xml).toContain('group="wMain" tag="1d6_5"');
    expect(xml).toContain("!thingid.mNatural & !Ability.iWild");
  }
  const path = "dist/Type20-forms.user";
  await Bun.write(path, compile([...beasts, styles]));
  await Bun.$`python3 test/probe.py --forms ${path}`;
  await Bun.$`python3 tools/verify_herolab.py ${path}`;
}, 30000);
