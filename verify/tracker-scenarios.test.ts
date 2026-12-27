import { beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { compile } from "type20/herolab";
import { checks, draw, effectPools, luck, penalty, spellAdjustment } from "type20/pf1";
import { parseXml } from "../tools/xml";
import { verificationWorkspace } from "./workspace";
import { legacy } from "../test/fixtures/legacy";
import training from "../examples/training";
import harrowing from "../rules/harrowing";
import wild from "../examples/wild-watch";
import reserve from "../examples/advanced/reserve";
import wards from "../examples/wards";
import { checkRows } from "../test/simulation/rows";
import { checkHarrowing, checkSpending, checkEditing } from "../test/simulation/harrowing";
import { checkTraining, checkWards, checkReserve, checkNativeDraw } from "../test/simulation/trackers";

const dir = verificationWorkspace();
const file = (name: string) => join(dir, name);
  const gift = spellAdjustment({
    id: "pT20Gift",
    source: { name: "Test conferred effect" },
    onAdd: [
      { target: checks.attack, effect: penalty(1).persistent() },
      { target: checks.attack, effect: penalty(1).persistent() },
      { target: checks.anyD20, effect: luck(2).consumable() },
      { target: checks.attack, effect: luck(1).consumable() },
    ],
    endWhen: "allConsumed",
  });
  const drill = { ...training, layout: effectPools("Drill") } as const;
  const repeat = spellAdjustment({
    id: "pRepeat",source: { name: "Repeated choices" },endWhen: "manual",
    layout: effectPools("Rpt"),
    onAdd: draw([checks.attack,checks.reflex],4,{ replacement: true })
      .map(target => ({ target,effect: luck(1).consumable() })),
  });
  const expiring = spellAdjustment({
    id: "pExpire",source: { name: "Expiring wards" },endWhen: "allConsumed",
    layout: effectPools("Exp",{ policy: { cost: 2,spendOn: "activate" } }),
    onAdd: [
      ...[checks.attack,checks.reflex].flatMap(target => Array.from({ length: 3 },() => ({ target,effect: luck(1).consumable() }))),
      { target: checks.initiative,effect: penalty(1).persistent() },
    ],
  });

beforeAll(async () => {
  await Bun.write(file("Type20-legacy.user"), compile(legacy));
  await Bun.write(file("Type20-rows.user"), compile([training, { ...gift, placement: "conferred" }]));
});

test("Harrowing has one picker entry, one parameterized ability and no storage picks", () => {
  const xml = compile(harrowing);
  expect(xml.match(/<thing [^>]*compset="InPlay"/g)).toHaveLength(1);
  expect(xml.match(/<thing [^>]*compset="Ability"/g)).toHaveLength(1);
  expect(xml.match(/<bootstrap thing="T20HaUse"/g)).toHaveLength(12);
  expect(xml.match(/<assignval field="abValue2"/g)).toHaveLength(12);
  const things = parseXml(xml).all("thing");
  expect(things.map(t => t.attr("name")).sort()).toEqual(["Harrowing", "Harrowing bonus"]);
  expect(things.flatMap(t => t.all("bootstrap")).map(b => b.attr("thing"))).toEqual(Array(12).fill("T20HaUse"));
  expect(xml).toContain('<child entity="T20HaEnt"/>');
});

test("legacy rows across 648 readings, history and independent adjustments", () =>
  checkRows(file("Type20-legacy.user"), file("Type20-rows.user")), 30000);
test("pooled Harrowing across 648 readings and reloads", () => checkHarrowing(harrowing), 30000);
test("spending, expiry, pause, restoration and reroll", () => checkSpending(harrowing));
test("manual readings, invalidated uses and personal notes", () => checkEditing(harrowing));
test("fixed and repeated training effects", () => checkTraining(drill, repeat));
test("prepaid wards charge once and expire after the last activation", () =>
  checkWards(wards, expiring));
test("base-36 reserves survive reload", () => checkReserve(reserve));
test("native draws skip undersized catalogs and sample without replacement", () => checkNativeDraw(wild));

