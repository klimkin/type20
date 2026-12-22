import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { transformationProfiles } from "type20/pf1";
import rules, { tiers } from "../rules/beast-shape";
import { bestiary } from "../rules/catalog/bestiary";

const form = (tier: number, name: string) => rules[tier - 1]!.profiles!.find(p => p.name === name)!;
const grants = (tier: number, name: string) => form(tier, name).grants!.map(g => g.id);

test("all four menus include exactly the eligible base creatures and retain saved selections", () => {
  expect(rules.map(r => r.profiles!.length)).toEqual([50, 128, 199, 263]);
  for (const c of bestiary) {
    const small = ["small", "medium"].includes(c.size);
    const first = c.kind === "magical beast" ? (small ? 3 : 4) : small ? 1 :
      ["tiny", "large"].includes(c.size) ? 2 : 3;
    expect(rules.map(r => r.profiles!.some(p => p.name === c.name))).toEqual([1, 2, 3, 4].map(i => i >= first));
  }
  expect(form(1, "Leopard").id).toBe("t20B1Leo");
  expect(form(2, "Dire Tiger").id).toBe("t20B2Tig");
  expect(form(3, "Voonith").id).toBe("t20B3Voo");
  expect(form(4, "Dragonne").id).toBe("t20B4Dra");
  const xml = compile(rules);
  expect(xml.match(/compset="SelectHelp"/g)).toHaveLength(640);
  expect(xml).not.toContain("(sample)");
});

test("one animal can unlock grab, pounce, rake and rend at different ranks", () => {
  expect(grants(1, "Leopard")).not.toContain("raPounce");
  expect(grants(2, "Leopard")).toContain("raPounce");
  expect(grants(2, "Leopard")).toContain("raGrab");
  expect(grants(2, "Leopard")).not.toContain("wRake");
  expect(grants(3, "Leopard")).toContain("wRake");
  expect(grants(3, "Dire Ape")).not.toContain("wRend");
  expect(grants(4, "Dire Ape")).toContain("wRend");
  expect(grants(4, "Manticore")).toContain("wManSpike");
});

test("movement and senses use the lesser of the native and permitted capability", () => {
  expect(form(1, "Eagle").help).toContain("fly 30 ft.");
  expect(form(2, "Eagle").help).toContain("fly 60 ft.");
  expect(form(4, "Dragonne").help).toContain("fly 30 ft.");
  expect(form(3, "Bat").help).toContain("blindsense 20 ft.");
  expect(form(3, "Dolphin").help).toContain("blindsense 30 ft.");
  expect(form(4, "Ankheg").help).toContain("tremorsense 60 ft.");
  expect(form(4, "Ankheg").help).toContain("burrow 20 ft.");
  expect(form(3, "Voonith").help).toContain("swim 50 ft.");
});

test("the emitted selectors resolve every form's grants, dice and multiplicities", () => {
  for (const rule of rules) {
    const xml = compile(rule);
    const choices = new Map([...xml.matchAll(/<thing id="(\w+)" [^>]*compset="SelectHelp"[^>]*>([\s\S]*?)<\/thing>/g)]
      .map(([, id, body]) => [id, new Set([...body!.matchAll(/group="Custom" tag="(\w+)"/g)].map(m => m[1]))]));
    const links = [...xml.matchAll(/<bootstrap thing="(\w+)">([\s\S]*?)<\/bootstrap>/g)].map(([, id, body]) => ({
      id, tag: body!.match(/hero#Custom\.(\w+)/)![1],
      properties: Object.fromEntries([...body!.matchAll(/<autotag group="(\w+)" tag="(\w+)"/g)].map(m => [m[1], m[2]])),
    }));
    for (const profile of rule.profiles!) {
      const tags = choices.get(profile.id)!;
      const actual = links.filter(link => tags.has(link.tag)).map(({ id, properties }) => JSON.stringify([id, properties]));
      const wanted = profile.grants!.map(g => JSON.stringify([g.id, g.properties ?? {}]));
      expect(actual.sort()).toEqual(wanted.sort());
    }
  }
});

test("the new body supplies reach, hides melded attacks and exposes powers on Special", () => {
  const xml = compile(rules);
  expect(xml).toContain('phase="Render" priority="1000"');
  expect(xml).toContain('id="t20B4DraR" compset="RaceSpec"');
  expect(xml).toContain("!Custom.t20Poly");
  expect(xml).toContain("assign[Hide.Weapon]");
  expect(form(2, "Dire Tiger").effects).toContainEqual({ kind: "heroValue", id: "tReach", amount: 5, step: "reach" });
  expect(form(3, "Voonith").help).toContain("10 ft. with bite");
});

test("trample computes damage from Strength without showing the native racial save DC", () => {
  const xml = compile(rules[2]!);
  expect(xml).not.toContain('bootstrap thing="wTrample"');
  expect(xml).toContain("num1 = (hero.child[aSTR].field[aModBonus].value * 3)");
  expect(xml).toContain("num2 = round(num1 / 2,0,-1)");
  expect(xml).toContain('signed(num2) & ", spell DC)"');
  expect(grants(3, "Triceratops")).toContain("t20B3175T");
});

test("energy protection, vulnerabilities and spell DC notes are tier-specific", () => {
  expect(grants(3, "Electric Eel")).not.toContain("xDamRsElec");
  expect(form(4, "Electric Eel").help).toContain("resist electricity 20");
  expect(grants(4, "Winter Wolf")).toContain("xVulFire");
  expect(form(4, "Winter Wolf").grants!.some(g => g.special?.description.includes("6d6 cold"))).toBe(true);
  expect(() => transformationProfiles("x", [bestiary.find(c => c.name === "Viper")!], tiers[2])).toThrow("poison");
});
