import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { abilities, adjustment, appendDescription, hasRecord, raceActor, title, when, checks, creatureTypes, drawRaces, effectPools, luck, spellAdjustment } from "type20/pf1";
import { parseXml } from "../tools/xml";
import flanking from "../examples/flanking";
import { adjustments } from "./simulation/adjustments";
import { hero } from "./simulation/expressions";
import { pools } from "./simulation/pools";

test("Flanking Bonus defaults to zero and an empty source, as its rule text requests", () => {
  const h = hero();
  h.abilities.pstFlankin = { abValue2: 0, DescAppend: "" };
  const xml = compile(flanking);
  const fields = parseXml(xml).one("thing").all("fieldval");
  const initial = Object.fromEntries(fields.map(field => [field.attr("field"), field.attr("value")]));
  expect(initial).toMatchObject({ pAdjust: "0", pSource: "" });
  expect(Number(initial.pMinimum)).toBeLessThanOrEqual(0);
  expect(Number(initial.pMaximum)).toBeGreaterThanOrEqual(0);
  adjustments(xml)(flanking.id, { pIsOn: 1, pAdjust: Number(initial.pAdjust), pSource: initial.pSource! }, { hero: h });
  expect(h.abilities.pstFlankin.abValue2).toBe(0);
  expect(h.abilities.pstFlankin.DescAppend).toBe("{br}Flanking bonus +0 ");
});

test("race draws choose the first matching outcome, the last fallback, or refuse an unmatched catalog (docs/dsl.md)", () => {
  const encounter = drawRaces({ types: [creatureTypes.animal, creatureTypes.magicalBeast, creatureTypes.outsider], count: 1, replacement: false });
  const rule = spellAdjustment({
    id: "pClassify", source: { name: "Classify" }, endWhen: "manual",
    layout: effectPools("Class", { title: "Classify" }),
    onAdd: encounter.classify({
      animal: { target: checks.reflex, effect: luck(1).consumable() },
      magicalBeast: { target: checks.will, effect: luck(2).consumable() },
      outsider: { target: checks.attack, effect: luck(3).consumable() },
    }),
  });
  const tracker = pools(rule);
  for (const [tags, label] of [
    [["HasType.tpAnimal", "HasType.tpMagBeast"], "Reflex +1 (1/1)"],
    [["HasType.tpMagBeast"], "Will +2 (1/1)"],
    [["HasType.tpOutsider"], "Attack +3 (1/1)"],
    [["HasType.tpMagBeast", "HasType.tpOutsider"], "Will +2 (1/1)"],
    [["HasType.tpAnimal", "Helper.Obsolete"], undefined],
    [["HasType.tpMagBeast", "component.BaseComp"], undefined],
    [[], undefined],
  ] as const) {
    const f = tracker.fresh();
    let draws = 0;
    tracker.run(f, { catalog: [{ fields: { id: "rTrial", name: "Trial" }, tags: [...tags] }],
      random: () => { draws++; return 0; } });
    const shown = f.actions.filter(a => a.shown);
    expect(shown).toHaveLength(label ? 1 : 0);
    if (label) expect(String(shown[0]!.livename)).toBe("Classify - " + label);
    expect(draws).toBe(label ? 1 : 0);
  }
});

test("record existence checks read the hero or attached actor independently (docs/catalogs.md References)", () => {
  const actor = raceActor("familiar");
  const rule = adjustment({ id: "pOwners", name: "Owners", minion: actor.minion,
    effects: [when(hasRecord(abilities.scent), title("Hero")),
      when(actor.hasScent, appendDescription("Companion"))] });
  const run = adjustments(compile(rule));
  for (const heroHas of [false, true]) for (const companionHas of [false, true]) {
    const h = hero();
    if (heroHas) h.abilities.xScent = {};
    const fields = { pIsOn: 1, livename: "", DescAppend: "" };
    run(rule.id, fields, { hero: h, minionPicks: { familiar: companionHas ? ["xScent"] : [] } });
    expect(fields.livename).toBe(heroHas ? "Hero" : "");
    expect(fields.DescAppend).toBe(companionHas ? "{br}Companion" : "");
  }
});
