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

test("energy protection, vulnerabilities and spell DC notes are tier-specific", () => {
  expect(grants(3, "Electric Eel")).not.toContain("xDamRsElec");
  expect(form(4, "Electric Eel").help).toContain("resist electricity 20");
  expect(grants(4, "Winter Wolf")).toContain("xVulFire");
  expect(form(4, "Winter Wolf").grants!.some(g => g.special?.description.includes("6d6 cold"))).toBe(true);
  expect(() => transformationProfiles("x", [bestiary.find(c => c.name === "Viper")!], tiers[2])).toThrow("poison");
});
