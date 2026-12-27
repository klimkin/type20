import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import { abilities, adjustment, hasRecord, raceActor, title, when, checks, creatureTypes, drawRaces, effectPools, luck, spellAdjustment } from "type20/pf1";
import flanking from "../examples/flanking";
import { adjustments } from "./simulation/adjustments";
import { hero } from "./simulation/expressions";
import { pools } from "./simulation/pools";

test("Flanking Bonus defaults to zero and an empty source, as its rule text requests", () => {
  const h = hero();
  h.abilities.pstFlankin = { abValue2: 0, DescAppend: "" };
  adjustments(compile(flanking))(flanking.id, { pIsOn: 1, pAdjust: 0, pSource: "" }, { hero: h });
  expect(h.abilities.pstFlankin.abValue2).toBe(0);
  expect(h.abilities.pstFlankin.DescAppend).toBe("{br}Flanking bonus +0 ");
});

test("race draws choose the first matching outcome, the last fallback, or refuse an unmatched catalog (docs/dsl.md)", () => {
  const encounter = drawRaces({ types: [creatureTypes.animal, creatureTypes.magicalBeast], count: 1, replacement: false });
  const rule = spellAdjustment({
    id: "pClassify", source: { name: "Classify" }, endWhen: "manual",
    layout: effectPools("Class", { title: "Classify" }),
    onAdd: encounter.classify({
      animal: { target: checks.reflex, effect: luck(1).consumable() },
      magicalBeast: { target: checks.will, effect: luck(2).consumable() },
    }),
  });
  const tracker = pools(rule);
  for (const [tags, label] of [
    [["HasType.tpAnimal", "HasType.tpMagBeast"], "Reflex +1 (1/1)"],
    [["HasType.tpMagBeast"], "Will +2 (1/1)"],
    [[], undefined],
  ] as const) {
    const f = tracker.fresh();
    let draws = 0;
    tracker.run(f, { catalog: tags.length ? [{ fields: { id: "rTrial", name: "Trial" }, tags: [...tags] }] : [],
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
      when(actor.hasScent, { kind: "appendDescription", label: "Companion" })] });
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

