import { declaredTags } from "./simulation/tags";
import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import {
  adjustment, appendDescription, choose, chooseRaceActor, forEach, nameOf, raceActor, when,
} from "type20/pf1";
import { parseXml } from "../tools/xml";
import { granted } from "./simulation/adjustments";
import { script } from "./simulation/script";
import probe from "../diagnostics/race-actor";

test("a fixed race binds only to its minion and an editable one has no race dependency", () => {
  const fixed = compile(probe[0]!);
  expect(fixed).toContain('<minion id="mT20Leo">');
  expect(fixed).toContain('<tag group="Hero" tag="FixedRace"/>');
  expect(fixed.match(/<bootstrap /g)).toHaveLength(1);
  expect(fixed).toMatch(/<minion [^>]+>\s*<tag [^>]+>\s*<bootstrap thing="rmLeopard"\/>\s*<\/minion>/);
  const editable = compile(probe[1]!);
  expect(editable).toContain('<minion id="mT20Free"/>');
  expect(editable).not.toMatch(/FixedRace|<bootstrap|rmLeopard|rmDiTiger|\b\d+d\d+\b/);
  expect(editable).toContain("foreach pick in hero.minion[mT20Free] from BaseNatWep");
  expect(editable).toContain("foreach pick in hero.minion[mT20Free] from RaceAbil");
  expect(editable).toContain("foreach pick in hero from BaseNatWep");
  expect(editable).toContain('phase="Final" priority="999999"');
  expect(editable).toContain('hero.minion[mT20Free] from Ability where "thingid.xClimb"');
  expect(editable).toContain("if (eachpick.field[abValue].value > 0) then");
});

test("the adjustment picker drives one actor and cleans only its specified movement values", () => {
  const xml = compile(probe[2]!);
  const thing = parseXml(xml).one("thing");
  const actor = thing.one("minion", { id: "mT20Pick" });
  const select = script(thing.one("eval", { phase: "First", priority: "1" }).text);
  const knownTags = declaredTags([thing]);
  const races = actor.all("bootstrap");
  expect(races).toHaveLength(3);
  for (const id of ["", "rmLeopard", "rmDiTiger", "rmEagle"]) {
    const tags: string[] = [];
    select({ pChosen: id }, { minions: { mT20Pick: tags }, knownTags });
    const active = races.filter(r => granted(r.one("containerreq", { phase: "First", priority: "2" }).text, tags, knownTags));
    expect(active.map(r => r.attr("thing"))).toEqual(id ? [id] : []);
  }
  expect(thing.one("eval", { phase: "First", priority: "3" })).toBeDefined();
  for (const id of ["xClimb", "xFly"]) {
    expect(xml).toContain(`if (field[pChosen].chosen.isbootstrap[${id}] = 0) then\n` +
      `  perform hero.minion[mT20Pick].childfound[${id}].delete[Value.?]`);
  }
  expect(xml.match(/\.delete\[/g)).toHaveLength(2);
  expect(xml).not.toMatch(/hero\.childfound|\b\d+d\d+\b|combatant/);
  for (const control of probe.slice(0, 2)) expect(compile(control)).not.toContain(".delete[");
});

test("the actor binds to its own declared menu and rejects ambiguous or missing choices", () => {
  const build = (ids: string[], bind = true) => {
    const actor = chooseRaceActor("mAnimal", ids);
    return compile(adjustment({
      id: "pAnimal", name: "Animal", minion: actor.minion,
      inputs: bind ? [chooseRaceActor("mOther", ["rmEagle"]).inputs[0]!, ...actor.inputs] : [],
      effects: [appendDescription("Test")],
    }));
  };
  expect(build(["rmFox"])).toContain('compare(field[pChosen2].chosen.idstring,"rmFox")');
  expect(() => build(["rmFox"], false)).toThrow("Undeclared adjustment input");
  expect(() => build(["rmFox", "rmFOX"])).toThrow("Duplicate race choice");
  expect(() => build([])).toThrow("Empty definition filter");
});

test("filtered attacks and ability checks target the same attached actor", () => {
  const actor = raceActor("mRaptor");
  const xml = compile(adjustment({
    id: "pRaptor", name: "Raptor", minion: actor.minion, effects: [
      when(actor.hasPounce, appendDescription("Pounce")),
      forEach(actor.naturalAttacks.ofKind("talons"), attack => [appendDescription(attack.summary)]),
    ],
  }));
  expect(xml).toContain("hero.minion[mRaptor].childlives[raPounce]");
  expect(xml).toContain('foreach pick in hero.minion[mRaptor] from BaseNatWep where "thingid.wTalon"');
  expect(xml).not.toContain("hero.childlives[raPounce]");
});

test("a separate actor cannot leak collections or predicates to another adjustment", () => {
  const source = raceActor("mTestA");
  const other = raceActor("mTestB");
  const effects = [forEach(source.races, race => [appendDescription(nameOf(race))])];
  expect(() => compile(adjustment({
    id: "pOther", name: "Other", minion: other.minion, effects,
  }))).toThrow("Undeclared minion");
  expect(() => compile(adjustment({
    id: "pOther", name: "Other", effects: [when(source.hasGrab, appendDescription("Grab"))],
  }))).toThrow("Undeclared minion");
  expect(() => compile(adjustment({
    id: "pOther", name: "Other", minion: source.minion, inputs: [choose(source.races)], effects,
  }))).toThrow("Pick menus require the current hero");
  expect(() => compile(adjustment({
    id: "pOther", name: "Other", minion: raceActor("mTest", "bad!").minion, effects: [appendDescription("Test")],
  }))).toThrow("Invalid Hero Lab ID");
});
