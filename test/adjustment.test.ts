import { expect, test } from "bun:test";
import { parseXml } from "../tools/xml";
import { compile } from "type20/herolab";
import { adjustments } from "./simulation/adjustments";
import { hero as makeHero, type Options } from "./simulation/expressions";
import { bonusOf, add, adjustment, choose, counter, hero, maximum, minus, plus, skillBonus, times, weaponBonus } from "type20/pf1";
import { capAt, damageType, enhancement, floorAt, ignoreArmorSpeed, keen, multiply, sequenceOf, set } from "type20/pf1";
import examples, { keenWeapon, slashing } from "../examples/adjustments";
import training from "../examples/training";
import { above, all, any, atLeast, below, equal, forEach, matches, melee, shields, when, where, type Action } from "type20/pf1";
import { study, volley, elemental, nightSight } from "../examples/adjustments";
import { duel, focused, tuned } from "./fixtures/adjustments";
import { hasRecord, feats, switchedOff } from "type20/pf1";
import { activation, checks, resource } from "type20/pf1";
import { appendDescription, floorDivide, join, signed, situational, text, title } from "type20/pf1";
import { program as p } from "type20/core";
import { chooseDefinition, components } from "type20/pf1";

// docs/adjustments.md, December 28 Classic trial with No Selection.
test("unused pick and definition menus do not gate adjustments or activations", () => {
  const rule = adjustment({ id: "pMenu", name: "Menu", inputs: [choose(hero.skills), chooseDefinition(components.races)],
    effects: [add(checks.reflex, 5)],
    grants: [activation({ id: "aSample", name: "Sample", effects: [add(checks.will, 2)] })] });
  const run = adjustments(compile(rule));
  for (const enabled of [0, 1]) {
    const character = makeHero();
    character.sheet = { svRef: 0, svWill: 0 };
    run(rule.id, { pIsOn: enabled }, { hero: character }, [{ id: "aSample", fields: { abilActive: 1 } }]);
    expect(character.sheet).toMatchObject(enabled ? { svRef: 5, svWill: 2 } : { svRef: 0, svWill: 0 });
  }
});

test("a script reading only the second slot still requires its selection", () => {
  const rule = adjustment({ id: "pMenu", name: "Menu", inputs: [choose(hero.skills), choose(hero.skills)],
    effects: [add(checks.reflex, 5)],
    programs: [p.on("checkModifiers", [p.increase(p.numberField("Bonus", p.selection("pChosen2").chosen), 3)])] });
  const run = adjustments(compile(rule));
  const character = makeHero(), skill = { id: "skSwim", Bonus: 0 };
  character.sheet = { svRef: 0 };
  run(rule.id, { pIsOn: 1 }, { hero: character });
  expect(character.sheet.svRef).toBe(0);
  run(rule.id, { pIsOn: 1 }, { hero: character, menus: { pChosen2: skill } });
  expect([character.sheet.svRef, skill.Bonus]).toEqual([5, 3]);
});

test("a description on a stat goes to the pick that owns it", () => {
  const weapon = choose(hero.weapons);
  const rule = adjustment({ id: "pNote", name: "Note", inputs: [weapon],
    effects: [appendDescription("On the weapon", weaponBonus(weapon))] });
  const chosen = { fields: { id: "blade", DescAppend: "Old" }, tags: [] };
  const fields = { pIsOn: 1, DescAppend: "" };
  adjustments(compile(rule))(rule.id, fields, { chosen });
  expect(chosen.fields.DescAppend).toBe("Old{br}On the weapon");
  expect(fields.DescAppend).toBe("");
});

test("description notes can target a selected weapon or default to the adjustment", () => {
  const weapon = choose(hero.weapons);
  const rule = adjustment({
    id: "pLabel", name: "Label", inputs: [weapon],
    effects: [appendDescription("On the weapon", weapon), appendDescription("On the adjustment")],
  });
  const xml = compile(rule);
  expect(xml).toContain("doneif (field[pChosen].ischosen = 0)");
  expect(xml).toContain('field[pChosen].chosen.field[DescAppend].text &= "{br}" & "On the weapon"');
  expect(xml).toContain('\nfield[DescAppend].text &= "{br}" & "On the adjustment"');
  expect(() => compile({ ...rule, inputs: [] })).toThrow("Undeclared adjustment input");
});

test("selected equipment and class DCs use independent guarded schedules", () => {
  const xml = compile([...examples, focused, tuned, training]);
  expect(xml).toContain('group="Adjustment" tag="YourWep"');
  expect(xml).toContain('phase="First" priority="20000"');
  expect(xml).toContain("doneif (field[pIsOn].value = 0)\ndoneif (field[pChosen].ischosen = 0)\nfield[pChosen].chosen.field[Bonus].value += field[pAdjust].value");
  expect(xml).toContain('group="Adjustment" tag="ClassAbil"');
  expect(xml).toContain("if (hero.childlives[xChannel] <> 0) then\n  #dc[xChannel] += field[pAdjust].value");
  expect(xml).toContain('phase="PostAttr" priority="20000"');
  expect(xml).toContain("field[pChosen].chosen.field[abDC].value += field[pAdjust].value");
  expect(() => compile([...examples, keenWeapon])).toThrow("Duplicate thing");
});

test("conditional grants share the parent toggle and bind activation inputs locally", () => {
  expect(compile(nightSight)).toContain('<bootstrap thing="raLowLight">');
  expect(compile(nightSight)).toContain("fieldval:pIsOn <> 0");
  const xml = compile(duel);
  expect(xml).toContain('field="actUserMin" value="2"');
  expect(xml).toContain('field="actUserMax" value="8"');
  expect(xml).toContain("root.field[pSource].text");
  expect(xml).toContain("hero.child[Attack].field[Bonus].value += field[actUser].value");
  expect(xml).toContain("#skillbonus[skBluff] += field[actUser].value");
  expect(xml).toContain("#skillbonus[skSenseMot] += field[actUser].value");
  expect(xml).toContain('phase="PreAttr"');
  const shared = compile([duel, { ...duel, id: "pOther" }]);
  expect(shared.match(/<thing id="aDuel"/g)).toHaveLength(1);
  expect(shared.match(/<bootstrap thing="aDuel"/g)).toHaveLength(2);
  expect(() => compile([duel, duel])).toThrow("Duplicate thing");
});

test("each example adds exactly one selectable adjustment", () => {
  const entries = parseXml(compile(examples)).all("thing").filter(t => t.attr("compset") === "InPlay");
  expect(entries.map(t => t.attr("name"))).toEqual([
    "Channel Energy DC", "Keen Weapon", "Weapon Damage Type, Slashing", "Knowledge Skill Bonus", "Weapon Elemental Damage", "Rapid Shot Preview", "Low-Light Vision",
  ]);
});

test("another ability can use an Adjust counter alongside a native daily resource", () => {
  const amount = counter({ min: 1, max: 3 });
  const focus = (daily: number) => adjustment({
    id: "pFocus", name: "Focus", inputs: [amount], grants: [
      activation({ id: "aFocus", name: "Focus", effects: [add(checks.initiative, amount)] }),
      resource({ id: "tFocus", name: "Focus uses", daily }),
    ],
  });
  expect(compile(focus(3))).toContain("hero.child[Initiative].field[Bonus].value += root.field[pAdjust].value");
  expect(compile(focus(3))).toContain('field="trkMax" value="3"');
  expect(compile(focus(3))).toContain('group="Usage" tag="Day"');
  expect(() => compile(focus(0))).toThrow("positive daily");
  expect(() => compile(adjustment({ id: "pVoid", name: "Empty" }))).toThrow("Empty adjustment");
});

test("text inputs and calculated labels stay distinct from sheet mechanics", () => {
  expect(compile(elemental)).toContain("#extradamage[field[pChosen].chosen,field[pSource].text,field[name].text]");
  expect(compile(elemental)).toContain('field[livename].text = field[pChosen].chosen.field[name].text & " " & field[pSource].text');
  const skill = choose(hero.skills);
  const note = text('Against "giants" & allies');
  const n = counter();
  const label = join(note, " ", signed(floorDivide(n, 2)));
  const rule = adjustment({ id: "pScout", name: "Scout", inputs: [skill, n, note],
    effects: [situational(skill, label)] });
  expect(compile(rule)).toContain("Against &quot;giants&quot; &amp; allies");
  const apply = adjustments(compile(rule));
  for (const [pAdjust, text] of [[5, "Giants +2"], [-3, "Giants -2"]] as const) {
    const notes: NonNullable<Options["notes"]> = [];
    const chosen = { fields: { id: "skStealth", Bonus: 4 }, tags: [] };
    apply(rule.id, { pIsOn: 1, pSource: "Giants", name: "Scout", pAdjust }, { notes, chosen });
    expect(notes).toEqual([{ target: "skStealth", text, source: "Scout" }]);
    expect(chosen.fields.Bonus).toBe(4);
  }
  expect(() => compile({ ...rule, effects: [title('bad"literal')] })).toThrow("Unsafe");
  expect(() => compile({ ...rule, inputs: [text(), note, text()] })).toThrow("two text");
  expect(() => compile({ ...rule, effects: [title(signed(floorDivide(n, 0)))] })).toThrow("positive");
});

test("Rapid Shot previews the extra attack and descending remaining attacks only with the feat", () => {
  const apply = adjustments(compile(volley));
  for (const [attack, count, preview] of [[12, 3, "+10/+10/+5/+0"], [7, 2, "+5/+5/+0"], [1, 1, "-1/-1"]] as const) {
    for (const state of ["missing", "off", "abilActive", "abilAct2"]) {
      const hero = makeHero();
      if (state !== "missing") hero.abilities.fRapidShot = { abilActive: 0, abilAct2: 0, [state]: 1 };
      const chosen = { fields: { id: "bow", livename: "Bow", wRanAtk: attack, "wNumAttTbl[0]": count }, tags: [] };
      apply(volley.id, { pIsOn: 1 }, { hero, chosen });
      expect(chosen.fields.livename).toBe(state === "off" ? "Bow [RS " + preview + "H]" : "Bow");
      expect(chosen.fields.wRanAtk).toBe(attack);
    }
  }
});

test("a single condition can still check 59 alternatives or requirements", () => {
  const n = counter({ min: 0, max: 60 });
  const values = Array.from({ length: 59 }, (_, i) => i + 1);
  const trial = adjustment({ id: "pLong", name: "Long", inputs: [n], effects: [
    when(any(...values.map(i => equal(n, i))), add(checks.will, 2)),
    when(all(...values.map(i => below(n, i))), add(checks.reflex, 3)),
  ] });
  const run = adjustments(compile(trial));
  for (const [pAdjust, expected] of [[0, { svRef: 3 }], [1, { svWill: 2 }], [30, { svWill: 2 }],
    [59, { svWill: 2 }], [60, {}]] as const) {
    const hero = makeHero();
    run(trial.id, { pIsOn: 1, pAdjust }, { hero });
    expect(hero.sheet).toEqual(expected);
  }
});

test("nested conditions read only the branches needed to decide the result", () => {
  const n = counter();
  const guard = all(above(n, 0), any(equal(n, 1), all(atLeast(n, 3), hasRecord(feats.rapidShot),
    switchedOff(feats.rapidShot))), below(n, 5));
  const trial = adjustment({ id: "pGuard", name: "Guard", inputs: [n],
    effects: [when(guard, title("Ready"))] });
  const run = adjustments(compile(trial));
  for (const [pAdjust, present, expected] of [[0, false, ""], [1, false, "Ready"], [2, true, ""],
    [3, false, ""], [3, true, "Ready"], [5, true, ""]] as const) {
    const hero = makeHero();
    if (present) hero.abilities.fRapidShot = { abilActive: 0, abilAct2: 0 };
    const fields = { pIsOn: 1, pAdjust, livename: "" };
    run(trial.id, fields, { hero });
    expect(fields.livename).toBe(expected);
  }
});

test("a missing feat is never read after a decisive all or any term", () => {
  const feat = feats.powerAttack;
  for (const [guard, shown] of [
    [all(hasRecord(feat), switchedOff(feat)), false],
    [any(equal(2, 2), all(switchedOff(feat), equal(1, 1))), true],
  ] as const) {
    const rule = adjustment({ id: "pSafe", name: "Safe", effects: [when(guard, title("Visible"))] });
    const fields = { pIsOn: 1, livename: "" };
    adjustments(compile(rule))(rule.id, fields, { hero: makeHero(), tags: [] });
    expect(fields.livename).toBe(shown ? "Visible" : "");
  }
});

test("a reminder can disappear while the matching ability is active", () => {
  const xml = compile(adjustment({ id: "pHint", name: "Hint",
    effects: [when(hasRecord(feats.powerAttack), when(switchedOff(feats.powerAttack), title("Power Attack is off")))] }));
  expect(xml).toContain("if (hero.childlives[fPowerAtt] <> 0) then\n  if ((hero.child[fPowerAtt].field[abilActive].value + hero.child[fPowerAtt].field[abilAct2].value) = 0) then");
});

test("fixed skill groups apply their bonuses once without looping over skills", () => {
  const xml = compile(adjustment({ id: "pLore", name: "Lore", effects: [add(checks.knowledge, 3), add(checks.skills, 1)] }));
  expect(xml).toContain("#skillbonus[AllKnow] += 3");
  expect(xml).toContain("#skillbonus[AllSkills] += 1");
  expect(xml).not.toContain("foreach");
  const h = makeHero();
  h.sheet = { AllKnow: 2, AllSkills: 4 };
  adjustments(xml)("pLore", { pIsOn: 1 }, { hero: h });
  expect(h.sheet).toEqual({ AllKnow: 5, AllSkills: 5 });
});

test("collection filters constrain both menus and iteration, and cannot escape scope", () => {
  expect(compile(study)).toContain('if (field[pAdjust].value > 0) then\n  foreach pick in hero from BaseSkill where "Helper.SkCatKnow"\n    eachpick.field[Bonus].value += field[pAdjust].value\n  nexteach\nendif');
  const shield = choose(where(hero.armor, shields));
  const rule = adjustment({
    id: "pWall", name: "Shield Wall", inputs: [shield],
    effects: [when(all(matches(shield, shields), any(equal(1, 1), below(1, 2))),
      ...ignoreArmorSpeed(shield), add(shield, enhancement(2)))],
  });
  const xml = compile(rule);
  expect(xml).toContain('field="pCandExpr" value="component.BaseArmor &amp; EquipType.Shield"');
  const apply = adjustments(xml);
  for (const isShield of [false, true]) {
    const hero = makeHero();
    const chosen = { fields: { id: "item" }, tags: ["ArmorCateg.Slows", isShield ? "EquipType.Shield" : "EquipType.Armor"] };
    apply(rule.id, { pIsOn: 1 }, { chosen, hero });
    expect(chosen.tags.includes("ArmorCateg.Slows")).toBe(!isShield);
    expect(hero.bonuses.item?.BonEnhance ?? 0).toBe(isShield ? 2 : 0);
  }
  const leaked: Action[] = [];
  const loop = forEach(hero.weapons, weapon => {
    leaked.push(add(weaponBonus(weapon), 1));
    return leaked;
  });
  expect(() => compile({ ...rule, effects: [loop, ...leaked] })).toThrow("outside");
  expect(() => compile({ ...rule, effects: [forEach(hero.skills, () => [loop])] })).toThrow("Nested");
  // @ts-expect-error Armor filters cannot target a weapon menu.
  expect(() => where(hero.armor, melee)).toThrow("armor filter");
});

test("keen only assigns the native tag and leaves the threat range to Hero Lab", () => {
  const xml = compile(keenWeapon);
  expect(xml).toContain("perform field[pChosen].chosen.assign[Helper.Keen]");
  expect(xml).toContain('phase="PreLevel" priority="5000"');
  expect(xml).not.toContain("wCritMin");
  expect(xml).not.toContain("delete[");
  const everyMelee = compile(adjustment({ id: "pHone", name: "Honed Blades",
    effects: [forEach(where(hero.weapons, melee), weapon => [keen(weapon)])] }));
  expect(everyMelee).toContain('foreach pick in hero from BaseWep where "wCategory.Melee"\n  perform eachpick.assign[Helper.Keen]');
});

test("weapon property replacement clears conflicts, additions preserve existing types", () => {
  expect(compile(slashing)).toContain("delete[wType.?]\nperform field[pChosen].chosen.assign[wType.S]");
  const blade = choose(hero.weapons);
  const xml = compile({ ...slashing, inputs: [blade], effects: damageType(blade, "piercing", "add") });
  expect(xml).not.toContain("delete");
  expect(xml).toContain("assign[wType.P]");
  expect(xml).toContain('tag="NoIncr"');
});

test("armor effects and numeric operations preserve ordering within their evaluation", () => {
  const armor = choose(hero.armor);
  const skill = choose(hero.skills);
  const stat = skillBonus(skill);
  const xml = compile(adjustment({
    id: "pFitted", name: "Fitted", inputs: [armor, skill],
    effects: [...ignoreArmorSpeed(armor), add(armor, enhancement(2)),
      sequenceOf(set(stat, 3), multiply(stat, 2), floorAt(stat, 4), capAt(stat, 5))],
  }));
  expect(xml).toContain("delete[ArmorCateg.SlowsEx]");
  expect(xml).toContain("#applybonus[BonEnhance,field[pChosen].chosen,2]");
  const value = "field[pChosen2].chosen.field[Bonus].value";
  expect(xml).toContain([3, `${value} * 2`, `maximum(${value},4)`, `minimum(${value},5)`]
    .map(rhs => value + " = " + rhs).join("\n"));
});

test("input identity distinguishes two menus and composes runtime arithmetic", () => {
  const first = choose(hero.skills);
  const second = choose(hero.skills);
  const n = counter({ min: 1, max: 4 });
  const rule = adjustment({
    id: "pTwo", name: "Assist", inputs: [first, second, n],
    effects: [add(skillBonus(second), maximum(1, minus(plus(bonusOf(skillBonus(first)), times(n, 2)), 3)))],
  });
  const xml = compile(rule);
  expect(xml).toContain('field="pAdjust" value="1"');
  expect(xml).toContain('field="pUsePicks" value="1"');
  expect(xml).toContain('field="pUsePicks2" value="1"');
  expect(xml).toContain("doneif (field[pChosen2].ischosen = 0)");
  expect(xml).toContain("field[pChosen2].chosen.field[Bonus].value += maximum(1,((field[pChosen].chosen.field[Bonus].value + (field[pAdjust].value * 2)) - 3))");
  expect(() => compile({ ...rule, inputs: [first, n] })).toThrow("Undeclared");
  expect(() => compile({ ...rule, inputs: [first, second, first] })).toThrow("Duplicate input");
  expect(() => compile({ ...rule, inputs: [first, second, choose(hero.skills)] })).toThrow("two selections");
  expect(() => compile({ ...rule, inputs: [n, counter()] })).toThrow("one adjustment counter");
  expect(() => compile({ ...rule, inputs: [counter({ min: 8, max: 1 })] })).toThrow("range");
  expect(() => compile({ ...rule, effects: [add(skillBonus(first), NaN)] })).toThrow("integer");
  // @ts-expect-error Equipment operations cannot target a skill.
  expect(() => weaponBonus(first)).toThrow("weapon pick");
});
