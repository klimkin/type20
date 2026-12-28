import { expect, test } from "bun:test";
import { companion, compile } from "type20/herolab";
import { bonusItems } from "type20/bonus-items";
import {
  abilities, books, classAbilities, classAbility, classes, gear, equipment, creatureTypes, domains, feats, ragePower, skills, spells, userSource, weapons,
  add, abilityDC, itemSpell, competence, components, pickOf, record, skillBonus,
  animalCompanion, animalTrick, casterLevelManeuvers, catalog, checks, conferredChecks, creatureSubtype, morale,
  maximum, abilityModifier, against, dodgeBonus, scaling, floorDivide, sourceClassLevel, deity, equipmentOccupancy, feat, inheritedTemplate, innate, monster, thrownAttack, wondrousItem, channelDice,
} from "type20/pf1";
import patrol from "../examples/river-patrol";
import bellwater from "../examples/bellwater";
import items from "../examples/advanced/outfitter";
import { script, valid } from "./simulation/script";
import { hero } from "./simulation/expressions";
import { saveLayout, incompatibilities } from "../tools/save-compatibility";
import { expandEvaluations, parseXml } from "../tools/xml";

const fixture = { id: "demo", name: "Demo" };
const generate = (...records: Parameters<typeof catalog>[0]["records"]) =>
  compile(catalog({ name: "Fixture", records }));

test("River Patrol builds an independent catalog with its native replacements", () => {
  const xml = compile(patrol);
  expect(xml.match(/<thing /g)).toHaveLength(13);
  expect(xml).not.toContain("Hero.RageStance");
  expect(xml).not.toMatch(/T20Bell|Bellskate|deiT20Kell|deiT20Rusk/);
  expect(xml).not.toContain('<before name="Companion Level Calculated"/>');
  expect(xml).toContain('replaces="tmFeyTouch"');
  expect(xml).toContain('replaces="cBbnGuardS"');
  expect(companion(patrol)).toBeUndefined();
  expect(() => compile([patrol,patrol])).toThrow("Duplicate thing");
});

test("Bellwater owns its two deities, subtype and five NPC races independently of River Patrol", () => {
  const xml = compile(bellwater);
  const document = parseXml(xml);
  expect(document.one("thing", { id: "rT20Hush" }).attr("description")).toContain("{b}At low tide{/b}\\n");
  const records = document.all("thing");
  expect(records.map(r => r.attr("id")).sort()).toEqual([
    "deiT20Kell","deiT20Rusk","rT20Buoy","rT20Ferry","rT20Hush","rT20Keel","rT20Squall","stT20Skate",
  ]);
  for (const record of records) {
    expect(record.one("usesource").attr("source")).toBe("T20Bell");
    if (record.attr("compset") === "Race") {
      expect(record.one("tag", { group: "RaceType" }).attr("tag")).toBe("NPC");
      expect(record.one("bootstrap", { thing: "stT20Skate" })).toBeDefined();
    }
  }
  expect(xml.match(/<eval /g)).toHaveLength(5);
  expect(xml.match(/<autotag group="Subtype" tag="stT20Skate"/g)).toHaveLength(9);
  expect(companion(bellwater)).toBeUndefined();
  expect(parseXml(compile([patrol,bellwater])).all("thing")).toHaveLength(21);
});

test("Bellwater deities keep distinct alignments, favored weapons and domains", () => {
  const document = parseXml(compile(bellwater));
  for (const [id, alignment, weapon, domains] of [
    ["deiT20Kell", "LawEvil", "wLongspear", ["cdLaw", "cdGreed", "cdTyranny"]],
    ["deiT20Rusk", "ChaotEvil", "wDagger", ["cdChaos", "cdDestruct", "cdTrickery"]],
  ] as const) {
    const deity = document.one("thing", { id, compset: "Deity" });
    expect(deity.one("tag", { group: "AlignTemp" }).attr("tag")).toBe(alignment);
    expect(deity.one("tag", { group: "WepProf" }).attr("tag")).toBe(weapon);
    const allowed = deity.all("tag").filter(t => t.attr("group") === "AllowDom");
    expect(allowed.map(t => t.attr("tag"))).toEqual([...domains]);
  }
});

test("item calculations, rank gates and validation share the same selectors", () => {
  const xml = compile(items);
  const doc = parseXml(xml);
  expandEvaluations(doc);
  for (const item of doc.all("thing"))
    expect(item.one("eval",{phase:"First"}).text).toContain("field[usrChosen4].chosen.idstring");
  expect(xml.match(/<evalrule /g)).toHaveLength(16);
  expect(xml.match(/<portal /g)).toHaveLength(32);
  expect(xml).toContain("field[usrIndex].value * field[usrIndex].value * 1000");
  expect(xml).toContain("field[iCL].value = field[usrIndex].value / 5 * 2");
  expect(xml).toContain("perform assign[SpecialTab.GRRing]");
  expect(xml).toContain('field[livename].text &= "Foresight"');
  for (const i of [1,2,3]) {
    expect(xml).toContain(`if (field[usrIndex].value < ${2*i}) then\n  portal[intSkill${i}].visible = 0`);
    expect(xml).toContain(`validif (field[usrIndex].value < ${2*i})`);
  }
});

test("Outfitter preserves higher grants and only counts eligible skills for ranks and naming", () => {
  const doc = parseXml(compile(items));
  const item = doc.one("thing", { id: "ioPatStat" });
  const procedures = doc.procedures;
  const run = ["PostLevel", "Render"].map(phase => script(item.one("eval", { phase }).text, phase, procedures));
  function evaluate(usrIndex: number, { int = true, first = true, gIsEquip = 1, existing = [] as number[] } = {}) {
    const h = hero();
    h.sheet.tHitDice = 10;
    const picks = ["Fly","Ride","Swim"].map((name,i) => ({ name, skItem: existing[i] ?? 0 }));
    const skills = Object.fromEntries(picks.map((pick,i) => ["gInnaSkl"+(i+1),pick]).slice(first ? 0 : 1));
    const id = int ? "aINT" : "aWIS";
    const options = { component: item.attr("compset"), hero: h, skills, tags: ["Hero.EqpHBand"],
      menus: { usrChosen1: { id, livename: int ? "Intelligence" : "Wisdom" } },
      menuTags: { usrChosen1: ["IsAttr." + id, "AttribCat.Mental"] },
    };
    const fields = { usrIndex, gIsEquip, livename: "", gCost: 0 };
    for (const evaluate of run) evaluate(fields, options);
    expect(h.bonuses[id]?.BonEnhance ?? 0).toBe(gIsEquip ? usrIndex : 0);
    return [fields.livename, fields.gCost, ...picks.map(pick => pick.skItem)];
  }
  const headband = "Headband of Deep Intelligence ";
  expect(evaluate(6)).toEqual([headband + "+6 (Fly, Ride, Swim)", 36000, 10, 10, 10]);
  expect(evaluate(6, { existing: [13,3,12] })).toEqual([headband + "+6 (Fly, Ride, Swim)", 36000, 13, 10, 12]);
  expect(evaluate(2, { existing: [3,13,4] })).toEqual([headband + "+2 (Fly)", 4000, 10, 13, 4]);
  expect(evaluate(2)).toEqual([headband + "+2 (Fly)", 4000, 10, 0, 0]);
  expect(evaluate(1)).toEqual([headband + "+1", 1000, 0, 0, 0]);
  expect(evaluate(5)).toEqual([headband + "+5 (Fly, Ride)", 25000, 10, 10, 0]);
  expect(evaluate(6, { int: false })).toEqual(["Headband of Clear Wisdom +6", 36000, 0, 0, 0]);
  expect(evaluate(4, { first: false })).toEqual([headband + "+4 (Ride)", 16000, 0, 10, 0]);
  expect(evaluate(2, { gIsEquip: 0 })).toEqual([headband + "+2 (Fly)", 4000, 0, 0, 0]);
});

test("a different skill item controls its slot policy, price, limits and linked editor", () => {
  const spec = {
    name: "Accessories", author: "Test", procedures: { name: "testName", weight: "testWeight", warning: "testWarning" },
    slots: [{ slot: "feet", noun: "Shoes", weight: 2 }],
    items: [{
      ...fixture, target: "skill", min: 2, max: 8, required: "Pick a skill",
      form: { id: "Shoe", title: "Shoes", panel: "Fit", template: "Skills", defaultSlot: "feet", excludedSlots: [] },
      checkSlot: "testFit", affinity: { preferred: { skClimb: ["feet"] } },
      pricing: { base: 75, extra: 1.2, offSlot: 0.3 }, caster: { multiplier: 1, extra: 3 },
    }],
  } as const;
  const item = spec.items[0];
  const annotated = { ...item, summary: "Trail shoes", sources: [{ source: "Trail" }], replaces: "ioShoes" };
  const annotatedXml = compile(bonusItems({ ...spec, items: [annotated] }));
  expect(annotatedXml).toContain('summary="Trail shoes"');
  expect(annotatedXml).toContain('replaces="ioShoes"');
  expect(annotatedXml).toContain('<usesource source="Trail"');
  const misspelled = { ...item, summry: "Trial" };
  expect(() => bonusItems({ ...spec, items: [misspelled] })).toThrow("summry");
  const mispriced = { ...item, pricing: { ...item.pricing, forumla: () => 0 } };
  expect(() => bonusItems({ ...spec, items: [mispriced] })).toThrow("forumla");
  const wrongCaster = { ...item, caster: { ...item.caster, divisior: 5 } };
  expect(() => bonusItems({ ...spec, items: [wrongCaster] })).toThrow("divisior");
  const file = bonusItems(spec);
  expect(file).not.toHaveProperty("purchaseRanges");
  const cheaper = bonusItems({ ...spec, items: [{ ...spec.items[0], max: 5 }] });
  expect(incompatibilities({ shoes: saveLayout(file) }, { shoes: saveLayout({ ...cheaper }) }).join())
    .toContain("demo/purchase range: expected 2..8, found 2..5");
  const xml = compile(file);
  expect(xml).toContain('field[livename].text = "Shoes of "');
  expect(xml).toContain("field[usrIndex].value * field[usrIndex].value * 75");
  expect(xml).toContain("field[gCost].value += bc * 0.3");
  expect(xml).toContain("field[usrIndex].value > 8");
  expect(xml).not.toContain("usrChosen1");
  expect(compile(companion(file)!)).toContain('form="pShoe"');
  const first = spec.items[0];
  const other = { ...first, id: "other", form: { ...first.form, id: "Second" } };
  const shared = compile(bonusItems({ ...spec, items: [first,other] }));
  expect(shared.match(/<procedure id="testFit"/g)).toHaveLength(1);
  expect(shared.match(/call testFit/g)).toHaveLength(6);
  expect(() => bonusItems({ ...spec, items: [first, { ...other, affinity: {
    preferred: { skSwim: ["feet"] },
  } }] })).toThrow("Conflicting slot rules");
  expect(() => bonusItems({ ...spec, items: [{ ...first, pricing: { ...first.pricing, base: -1 } }] })).toThrow("pricing");
  // @ts-expect-error Direct builds still require item slots.
  expect(() => bonusItems({ ...spec, slots: [] })).toThrow("distinct item slots");
  expect(() => bonusItems({ ...spec, items: [{ ...spec.items[0], max: 1 }] })).toThrow("limits");
  expect(() => bonusItems({ ...spec, slots: [{ slot: "feet", noun: 'bad"' }] })).toThrow("Unsafe");
});

test("catalog fields, equipment timing and requirements vary independently", () => {
  const xml = generate(
    wondrousItem({ ...fixture, cost: 15, slot: "neck",
      effects: [add(skillBonus(pickOf(skills.perception)), competence(3)), channelDice("negative", 1)],
    }),
    animalTrick({ id: "tJump", name: "Jump", dc: 12, requiresFeat: "fJump" }),
    deity({ id: "dT", name: "Test", alignment: "LE", symbol: "Y", nation: "T", portfolio: "Life",
      domains: [domains.law], favoredWeapons: [weapons.dagger] }),
    feat({ id: "fJump", name: "Jump", requirements: [{ message: "Needs elf", raceGroup: "Elf" }] }),
  );
  expect(xml).toContain("#competencebonus[hero.childfound[skPercep], 3]");
  expect(xml).toContain("Helper.ChannelNeg");
  expect(xml).toContain('phase="PostLevel" priority="19000" index="2"');
  expect(xml).toContain('field="triDC" value="12"');
  expect(xml).toContain('group="AllowDom" tag="cdLaw"');
  expect(xml).toContain('group="WepProf" tag="wDagger"');
  expect(xml).toContain("hero.tagis[RaceGroup.Elf]");
  // @ts-expect-error A racial ability is not a skill pick.
  expect(() => wondrousItem({ ...fixture, slot: "neck", cost: 1, effects: [add(skillBonus(pickOf(abilities.pounce)), competence(1))] })).toThrow("skill pick");
});

test("omitting replaces creates a record but an unresolved replacement fails", () => {
  const spec = { id: "fStudy", name: "Study" };
  expect(generate(feat(spec))).not.toContain("replaces=");
  expect(generate(feat({ ...spec, replaces: "fExternal" }))).toContain('replaces="fExternal"');
  for (const replaces of [undefined, null]) {
    // @ts-expect-error Direct builds may pass an unresolved reference.
    expect(() => generate(feat({ ...spec, replaces }))).toThrow("Study (fStudy) — Missing replacement target");
    // @ts-expect-error The same check applies to items.
    expect(() => generate(wondrousItem({ ...spec, slot: "neck", replaces }))).toThrow("Missing replacement target");
  }
});

test("class abilities and stances can replace native abilities by ID", () => {
  const doc = parseXml(generate(
    classAbility({ id: "cStudy", name: "Study", replaces: record(components.abilities, "cFoo") }),
    classAbility({ id: "cPath", name: "Path", optionFor: [classes.ranger],
      replaces: record(components.abilities, "cTrail") }),
    ragePower({ id: "cGuard", name: "Guard", class: classes.barbarian,
      toggle: "Guard", duration: 2, display: ["Gain ", " dodge"],
      bonus: add(dodgeBonus, 1), replaces: record(components.abilities, "cBbnGuardS") }),
  ));
  expect(doc.one("thing", { id: "cStudy" }).attr("replaces")).toBe("cFoo");
  expect(doc.one("thing", { id: "cPath" }).attr("replaces")).toBe("cTrail");
  expect(doc.one("thing", { id: "cGuard" }).attr("replaces")).toBe("cBbnGuardS");
  // @ts-expect-error A generic ability is still not a feat.
  expect(() => feat({ ...fixture, replaces: record(components.abilities, "cFoo") })).toThrow(/feat.*ability/);
});

test("replacements must match the kind of record being built", () => {
  const study = { id: "fStudy", name: "Study" };
  const invalid = { component: "Feat", identity: { ...study, replaces: skills.fly } };
  expect(() => generate(invalid)).toThrow(/Study \(fStudy\).*feat.*skill/);
  expect(() => generate({ ...feat(fixture), companion: invalid })).toThrow(/Study \(fStudy\).*feat.*skill/);
  // @ts-expect-error A skill cannot be replaced by a feat.
  expect(() => feat({ ...study, replaces: skills.fly })).toThrow(/Study \(fStudy\).*feat.*skill/);
  // @ts-expect-error Named references must also have the right kind.
  expect(() => feat({ ...study, replaces: domains.law })).toThrow(/feat.*domain/);
  // @ts-expect-error A feat cannot be replaced by gear.
  expect(() => gear({ ...study, cost: 1, weight: 1, replaces: feats.rapidShot })).toThrow(/gear.*feat/);
  // @ts-expect-error A class ability cannot replace a racial ability.
  expect(() => classAbility({ ...study, replaces: abilities.pounce })).toThrow(/class ability.*racial ability/);
  const xml = generate(
    classAbility({ ...study, replaces: classAbilities.guardedStance }),
    gear({ id: "gCoat", name: "Coat", cost: 3, weight: 1, replaces: equipment.furs }),
  );
  expect(xml).toContain('replaces="cBbnGuardS"');
  expect(xml).toContain('replaces="gFurs"');
});

test("catalog references use the original IDs for replacements, skills and master checks", () => {
  const bond = feat({ id: "fBond", name: "Bond", replaces: feats.powerAttack });
  const xml = generate(bond, animalCompanion({
    ...fixture, type: "tpAnimal", size: "medium", alignment: "N", hands: 0,
    grants: [], classes: [], byLevel: {}, requirements: [{ masterHas: bond, message: "Requires Bond" }],
  }), creatureSubtype({
    id: "stScout", name: "Scout", requiresType: "tpAnimal", classSkills: [skills.survival],
    grants: [], perHitDie: { innateSkills: [skills.stealth] },
  }));
  expect(xml).toContain('replaces="fPowerAtt"');
  expect(xml).toContain("master.childexists[fBond]");
  expect(xml).toContain('group="ClassSkill" tag="skSurvival"');
  expect(xml).toContain("#skillinnate[skStealth] += val");
});

test("unchecked catalog names fail while explicit native IDs remain available", () => {
  const creature = {
    id: "rOwl", name: "Owl", alignment: "N", size: "medium", type: creatureTypes.animal,
    grants: [], pickName: "Owl", environment: "Forest", organization: "Solitary", treasure: "None",
    hitDice: 1, hp: 4, challenge: 1, modifiers: {},
  } as const;
  const named = { ability: abilities.regeneration, amount: 2 }, external = { ability: "xRegen", amount: 3 };
  for (const improve of [[named, external], [external, named]]) {
    expect(() => monster({ ...creature, role: "combat", improve })).toThrow(/Owl.*Duplicate improvement.*xRegen/);
  }
  for (const role of ["Spell", "Combat", "constructor", "__proto__"]) {
    // @ts-expect-error A direct build accepts unchecked TypeScript.
    expect(() => generate(monster({ ...creature, role }))).toThrow("Unknown monster role: " + role);
  }
  const held = { ...fixture, occupiedBy: ["secondary"] } as const;
  // @ts-expect-error A native slot string is not a named slot.
  expect(() => generate(equipmentOccupancy({ ...held, slot: "EquipOff" }))).toThrow("Unknown equipment slot: EquipOff");
  // @ts-expect-error Use the Pathfinder name for the occupancy condition.
  expect(() => generate(equipmentOccupancy({ ...held, slot: "offHand", occupiedBy: ["wIs2nd"] })))
    .toThrow("Unknown occupancy condition: wIs2nd");
  // @ts-expect-error Named sizes are lowercase.
  expect(() => generate(monster({ ...creature, role: "combat", size: "Medium0" }))).toThrow("Unknown creature size");
  // @ts-expect-error A plain spell lacks an alternate form effect.
  expect(() => innate.alternateForm(spells.light, "an owl")).toThrow("polymorph effect");
  // @ts-expect-error The old boolean option silently omitted the sense.
  expect(() => innate.atWill(spells.light, "demo", true)).toThrow("sense");
  // @ts-expect-error Unknown slots must fail even with type checking disabled.
  expect(() => generate(wondrousItem({ ...fixture, slot: "EqpHand" }))).toThrow("Unknown body slot: EqpHand");
  // @ts-expect-error The usage period is named day in the DSL.
  expect(() => generate(feat({ ...fixture, uses: { count: 1, per: "Day" } }))).toThrow("Unknown usage period: Day");
  const xml = generate(monster({ ...creature, role: { id: "Spell" }, size: { id: "Medium0" } }),
    equipmentOccupancy({ ...held, slot: { id: "EquipOff" } }));
  expect(xml).toContain('group="RaceRole" tag="Spell"');
  expect(xml).toContain("Hero.EquipOff");
});

test("source declarations and alternate forms map to their native records", () => {
  const xml = generate(creatureSubtype({
    ...fixture, sources: [userSource("Test", "Test Source"), books.heroesFromTheFringe],
    requiresType: creatureTypes.animal, classSkills: [],
    grants: [innate.alternateForm(spells.alterSelf, "a human"), innate.atWill(spells.light, "demo", { sense: true })],
  }));
  expect(xml).toContain('source="Test" parent="UserParent" name="Test Source"');
  expect(xml).toContain('source="PCHeroFrin" parent="PCHeader"');
  expect(xml).toContain('thing="raChangeSh"');
  expect(xml).toContain('group="PolyEffect" tag="AlterSelf"');
  expect(xml).toContain('group="SpInfo" tag="spAlteSel2"');
  expect(xml).toContain('group="SpecType" tag="Sense"');
  expect(userSource("Test")).toEqual({ source: "Test" });
});

test("alternate forms use the chosen ability and reject unrelated or missing references", () => {
  const customSpell = { id: "spFoxForm", polymorphEffect: "FoxForm" };
  for (const [spell, target] of [
    [spells.alterSelf, record(components.racialAbilities, "raFoxForm")],
    [customSpell, "raFoxForm"],
  ] as const) {
    const xml = generate(creatureSubtype({
      ...fixture, requiresType: creatureTypes.outsider, classSkills: [],
      grants: [innate.alternateForm(spell, "a human", target)],
    }));
    const form = parseXml(xml).one("thing").one("bootstrap");
    expect(form.attr("thing")).toBe("raFoxForm");
    expect(form.one("autotag", { group: "SpInfo" }).attr("tag")).toBe(spell.id);
    expect(form.one("assignval", { field: "abText2" }).attr("value")).toBe("a human");
  }
  // @ts-expect-error The third argument names an ability.
  expect(() => innate.alternateForm(spells.alterSelf, "a human", skills.fly)).toThrow(/ability reference.*skill/);
  // @ts-expect-error Only omitting the ability selects Change Shape.
  expect(() => innate.alternateForm(spells.alterSelf, "a human", undefined)).toThrow("Missing ability reference");
  // @ts-expect-error Adding a polymorph tag cannot turn a skill into a spell.
  expect(() => innate.alternateForm({ ...skills.fly, polymorphEffect: "AlterSelf" }, "a human")).toThrow(/spell reference.*skill/);
});

test("installed references keep their Pathfinder kinds and spell levels", () => {
  const xml = generate(
    animalTrick({ ...fixture, dc: 12, requiresFeat: feats.improvedOverrun }),
    creatureSubtype({
      id: "stLantern", name: "Lantern", requiresType: creatureTypes.outsider,
      classSkills: [skills.fly], grants: [innate.atWill(spells.light, "stLantern")],
    }),
  );
  expect(xml).toContain('group="ReqFeat" tag="fImpOver"');
  expect(xml).toContain('group="NeedType" tag="tpOutsider"');
  expect(xml).toContain('group="ClassSkill" tag="skFly"');
  expect(xml).toContain('thing="spLight0"');
  // @ts-expect-error An at-will spell requires a spell reference.
  expect(() => innate.atWill(skills.swim, "stLantern")).toThrow("spell reference");
  // @ts-expect-error A domain cannot satisfy a feat requirement.
  expect(() => animalTrick({ ...fixture, dc: 12, requiresFeat: domains.law })).toThrow("feat reference");
});

test("creature records retain repeated tags, hit dice scaling and level-indexed companion values", () => {
  const subtype = creatureSubtype({ ...fixture, requiresType: "tpAnimal", classSkills: [],
    grants: [innate.attack({ kind: "bite", damage: "1d8", role: "primary", twoHanded: true })],
    perHitDie: { innateSkills: ["skSwim"], resistanceBase: 5 } });
  const creature = { size: "medium", alignment: "NG", type: "tpAnimal", grants: [innate.regeneration("fire", 1)] } as const;
  const xml = generate(subtype, monster({
    ...creature, id: "rHawk", name: "Hawk", role: "spellcaster", pickName: "Hawk", environment: "Forest",
    organization: "Solitary", treasure: "None", hitDice: 3, hp: 15, challenge: 2, modifiers: { DEX: 4 },
    featCountAdjustment: -2, bonusLanguageCountAdjustment: 1,
    improve: [{ ability: abilities.regeneration, amount: 2 }], ranksPerHitDie: [skills.fly],
  }), animalCompanion({ ...creature, id: "cPet", name: "Pet", hands: 0, classes: [classes.druid],
    byLevel: { 1: { DEX: 2 }, 4: { DEX: 4 } }, grants: [innate.advancement("xScent", 3)] }));
  expect(xml).toContain('field="rDEX" value="4"');
  expect(xml).toContain('field="rFeat" value="-2"');
  expect(xml).toContain('field="rLangBonus" value="1"');
  expect(xml).toContain('group="CompList" tag="cHelpDrd"');
  expect(xml).toContain("hero.child[xRegen].field[abImprove].value = 2");
  expect(xml).toContain("#skillinnate[skFly] += field[rHitDice].value");
  expect(xml).toContain('field="anDEX" index="3" value="4"');
  expect(xml).toContain("fieldval:anCompLev >= 3");
  expect(xml.match(/autotag group="Helper"/g)).toHaveLength(2);
  expect(xml).toContain("sr = 5 + #totallevelcount[]");
  expect(xml).toContain("#skillinnate[skSwim] += val");
  expect(() => innate.advancement("xScent", 0)).toThrow("level");
});

test("defense tiers, stance progression and check modifiers use the supplied values", () => {
  const xml = generate(
    inheritedTemplate({ ...fixture, page: 5, challenge: { fromHD: 2, increase: 2 }, summoning: "Test", grants: [],
      defenses: { reduction: { ability: "xDR", tiers: [{ fromHD: 1, amount: 2 }, { fromHD: 8, amount: 4 }] }, saves: [{ target: checks.reflex, amount: 1 }] } }),
    ragePower({ id: "cOther", name: "Other", class: classes.barbarian, toggle: "Act", duration: maximum(abilityModifier("STR"), 2),
      bonus: add(dodgeBonus, scaling({ base: 3, everyLevels: 4 })), display: ["Receive ", " dodge"] }),
    conferredChecks({ id: "pOther", name: "Other", duration: "1 min.", bonus: morale(-3), targets: [checks.saves] }),
  );
  expect(xml).toContain("herofield[tHitDice].value < 8");
  expect(xml).toContain("hero.child[svRef].field[Bonus].value += 1");
  expect(xml).not.toContain("MinionSR");
  expect(xml).toContain("round(field[xTotalLev].value / 4,0,-1) + 3");
  expect(xml).not.toContain("Hero.RageStance");
  const other = parseXml(xml).one("thing", { id: "cOther" });
  expect(other.one("eval", { phase: "PostAttr" }).text).toContain("field[abDuration].value += maximum(#attrmod[aSTR],2)");
  expect(xml).toContain("hero.childfound[ArmorClass].field[tACDodge].value += field[abValue].value");
  expect(() => scaling({ base: 1, everyLevels: 0 })).toThrow("Invalid level interval");
  expect(xml).toContain("#applypenalty[PenMorale, hero.child[svAll], penalty]");
  expect(xml).not.toContain("tConcCheck");
});

test("bellskates share spell scaling but each sting has its own damage or poison", () => {
  const document = parseXml(compile(bellwater));
  const subtype = document.one("thing", { id: "stT20Skate" });
  const scaling = subtype.one("eval", { phase: "First" }).text;
  expect(scaling).toContain("eachpick.field[sCL].value = val");
  expect(scaling).toContain("#applyvalue[xRegen, val]");
  expect(subtype.one("bootstrap", { thing: "spSeeAlig1" }).one("autotag", { group: "SpecType" }).attr("tag")).toBe("Sense");
  for (const [id, energy, dice] of [
    ["rT20Ferry", "Cold", "1d4"], ["rT20Buoy", "Fire", "1d6"],
    ["rT20Keel", "Acid", "1d8"], ["rT20Squall", "Elec", "3d6"],
  ] as const) {
    const damage = document.one("thing", { id }).one("bootstrap", { thing: "raEnerDam" });
    expect(damage.one("autotag", { group: "Target" }).attr("tag")).toBe("wSting");
    expect(damage.one("autotag", { group: "BloodEner" }).attr("tag")).toBe(energy);
    expect(damage.one("autotag", { group: "wMain" }).attr("tag")).toBe(dice);
  }
  const poison = document.one("thing", { id: "rT20Hush" }).one("bootstrap", { thing: "raPoiSTR" });
  expect(poison.one("autotag", { group: "Target" }).attr("tag")).toBe("wSting");
  expect(poison.one("assignval", { field: "abDuration" }).attr("value")).toBe("4");
});

test("bellskate hit points round down and only deepwater variants improve damage reduction and Fly", () => {
  const document = parseXml(compile(bellwater));
  expandEvaluations(document);
  for (const [id, dice, hp, deep] of [
    ["rT20Ferry", 3, 16, false], ["rT20Buoy", 4, 22, false], ["rT20Keel", 5, 27, true],
    ["rT20Hush", 8, 44, true], ["rT20Squall", 9, 49, true],
  ] as const) {
    const race = document.one("thing", { id, compset: "Race" });
    const value = (field: string) => Number(race.one("fieldval", { field }).attr("value"));
    expect(value("rHitDice")).toBe(dice);
    expect(value("rSpCastLev")).toBe(dice);
    expect(value("rHPStart")).toBe(hp);
    if (deep) {
      const effect = race.one("eval", { phase: "First" }).text;
      expect(effect).toContain("hero.child[xDamRdIron].field[abImprove].value = 3");
      expect(effect).toContain("#skillinnate[skFly] += field[rHitDice].value");
      expect(value("rLangBonus")).toBe(-1);
    } else expect(race.all("eval")).toHaveLength(0);
  }
});

test("a stance against some attacks is noted on Armor Class without raising the total", () => {
  const note = '#situational[hero.childfound[ArmorClass], signed(field[abValue].value) & " dodge vs. melee attacks", field[thingname].text]';
  const xml = compile(patrol);
  expect(xml).toContain(note);
  const guard = parseXml(xml).one("thing", { id: "cPatGuard" });
  expect(guard.one("eval", { phase: "PostLevel" }).text).not.toContain("abDuration");
  expect(guard.one("eval", { phase: "PostAttr" }).text.trimStart()).toStartWith(
    "field[abDuration].value += #attrbonus1[aCON]\ndoneif (tagis[Helper.SpcDisable] <> 0)");
  expect(xml).not.toContain("tACDodge");
  const ranged = generate(ragePower({ id: "cSlip", name: "Slip", class: classes.barbarian, toggle: "Act", duration: abilityModifier("WIS"),
    display: ["Gain ", " AC"],
    bonus: against("ranged attacks", add(dodgeBonus, scaling({ base: 1, everyLevels: 6 }))) }));
  expect(ranged).toContain("field[abDuration].value += #attrmod[aWIS]");
  expect(ranged).toContain('group="SpecSource" tag="cHelpBbn" name="Barbarian"');
  expect(ranged).toContain('group="abCategory" tag="BbnRagePow"');
  expect(ranged).toContain("Hero.Raging");
  expect(ranged).not.toContain("Hero.RageStance");
  expect(ranged).not.toContain("tACDodge");
  expect(ranged).toContain('signed(field[abValue].value) & " dodge vs. ranged attacks"');
  expect(() => ragePower({
    id: "cOld", name: "Old", class: classes.barbarian, toggle: "Act", duration: 1,
    display: ["Gain ", " AC"],
    // @ts-expect-error Use an ordinary dodge bonus instead of a script callback.
    bonus: { base: 1, everyLevels: 2, apply: () => [] },
  })).toThrow("add(dodgeBonus");
});

test("a spell attack can target one maneuver and check off-hand occupancy independently", () => {
  const attack = thrownAttack({ ...fixture, damage: "d4", damageType: "piercing", critical: { minimum: 19, multiplier: 3 } });
  const xml = generate(attack, casterLevelManeuvers({ id: "pForce", name: "Force", attack, prefix: "Force ", maneuvers: ["trip"] as const }),
    equipmentOccupancy({ id: "mOccupy", name: "Held", slot: "offHand", occupiedBy: ["secondary"] }));
  expect(xml).toContain('group="wType" tag="P"');
  expect(xml).toContain("hero.child[manTrip].assign[DescInfo.pForce]");
  expect(xml).toContain('group="wCritMin" tag="19"');
  expect(xml).toContain("Hero.EquipOff");
  expect(xml).toContain("fieldval:wIs2nd <> 0");
  expect(xml).not.toContain("wIsDouble");
  expect(xml).not.toContain("manGrapple");
});

test("a thrown volley caps its projectiles while maneuvers keep the full caster level", () => {
  const attack = thrownAttack({ ...fixture, damage: "d4", damageType: "piercing", critical: { minimum: 20, multiplier: 2 } });
  const spec = { id: "pVolley", name: "Volley", attack, prefix: "Hurled ", maneuvers: ["trip"] as const };
  const capped = generate(attack, casterLevelManeuvers({ ...spec, maxProjectiles: 5 }));
  expect(capped).toContain('macroArg = " x " & minimum(cl,5)\n#extradamage[focus, macroArg, ""]');
  expect(capped).toContain("modifier = cl - hero.child[Maneuver].field[tManSize].value - #BAB[]");
  expect(generate(attack, casterLevelManeuvers(spec))).toContain('" x " & cl');
  expect(compile(patrol)).toContain('macroArg = " x " & minimum(cl,15)\n#extradamage[focus, macroArg, ""]');
  expect(() => casterLevelManeuvers({ ...spec, maxProjectiles: 0 })).toThrow("projectile limit");
});

test("kind-specific catalog fields reject unrelated records before emitting tags or grants", () => {
  const god = { ...fixture, alignment: "LE", portfolio: "Storms", nation: "Sea", symbol: "Wave" } as const;
  // @ts-expect-error A skill cannot be worshipped as a domain.
  expect(() => deity({ ...god, domains: [skills.fly], favoredWeapons: [] })).toThrow("domain reference");
  // @ts-expect-error A skill is not a weapon.
  expect(() => deity({ ...god, domains: [], favoredWeapons: [skills.fly] })).toThrow("weapon reference");
  // @ts-expect-error A class menu cannot point to a skill.
  expect(() => classAbility({ ...fixture, optionFor: [skills.fly] })).toThrow("class or archetype reference");
  // @ts-expect-error A weapon cannot supply an item spell.
  expect(() => itemSpell(weapons.dagger)).toThrow("spell reference");
  // @ts-expect-error The tooltip must also point to a spell.
  expect(() => itemSpell(spells.light, skills.fly)).toThrow("spell reference");
  // @ts-expect-error An unresolved tooltip is not an omitted tooltip.
  expect(() => itemSpell(spells.light, undefined)).toThrow("spell reference");
  // @ts-expect-error A skill does not have an ability DC.
  expect(() => abilityDC(pickOf(skills.fly))).toThrow("ability pick");
  const subtype = { ...fixture, requiresType: creatureTypes.animal, grants: [], classSkills: [] };
  // @ts-expect-error A skill is not a creature type.
  expect(() => creatureSubtype({ ...subtype, requiresType: skills.fly })).toThrow("creature type reference");
  // @ts-expect-error An ability is not a class skill.
  expect(() => creatureSubtype({ ...subtype, classSkills: [abilities.pounce] })).toThrow("skill reference");
  // @ts-expect-error A skill cannot scale as an ability.
  expect(() => creatureSubtype({ ...subtype, perHitDie: { ability: skills.fly } })).toThrow("ability reference");
});

test("stance duration follows the effective class level including odd levels", () => {
  const xml = generate(ragePower({
    id: "cEndure", name: "Endure", class: classes.barbarian,
    toggle: "Endure", display: ["Gain ", " dodge"],
    duration: floorDivide(sourceClassLevel, 2), bonus: add(dodgeBonus, 1),
  }));
  const duration = script(parseXml(xml).one("thing").one("eval", { phase: "PostAttr" }).text);
  for (const [xTotalLev, rounds] of [[5, 2], [6, 3]] as const) {
    const fields = { xTotalLev, abDuration: 0, abilActive: 0 };
    duration(fields, { level: 12 });
    expect(fields.abDuration).toBe(rounds);
  }
});

test("a hidden third ability cannot affect price, caster level, name, ranks or bonuses", () => {
  const doc = parseXml(compile(items));
  const item = doc.one("thing",{id:"ioPatStat"});
  const procedures = doc.procedures;
  const h = hero();
  h.sheet.tHitDice = 8;
  const skill = {name:"Fly",skItem:0};
  const options = { hero:h,tags:["Hero.EqpHBand"],skills:{gInnaSkl1:skill},
    menus:{usrChosen1:{id:"aWIS",livename:"Wisdom"},usrChosen3:{id:"aINT",livename:"Intelligence"}},
    menuTags:{usrChosen1:["IsAttr.aWIS","AttribCat.Mental"],usrChosen3:["IsAttr.aINT","AttribCat.Mental"]},
  };
  const fields = {usrIndex:2,gIsEquip:1,livename:"",gCost:0,iCL:0};
  for (const phase of ["PostLevel","Render"])
    script(item.one("eval",{phase}).text,phase,procedures)(fields,options);
  expect(fields.livename).toBe("Headband of Clear Wisdom +2");
  expect([fields.gCost,fields.iCL]).toEqual([4000,4]);
  expect(h.bonuses).toEqual({aWIS:{BonEnhance:2}});
  expect(skill.skItem).toBe(0);
});

test("only unlocked rank choices can conflict with one another", () => {
  const item = parseXml(compile(items)).one("thing",{id:"ioPatStat"});
  const duplicates = item.all("evalrule").filter(r => r.attr("message").includes("skill should be different"));
  function failures(usrIndex:number,intelligence=true) {
    const ride = {name:"Ride"};
    const options = {tags:intelligence ? ["CalcAttr.aINT"] : [],
      skills:{gInnaSkl1:ride,gInnaSkl2:ride,gInnaSkl3:ride}};
    return duplicates.filter(r => !valid(r.text,{usrIndex},options)).length;
  }
  expect(failures(2)).toBe(0);
  expect(failures(4)).toBe(1);
  expect(failures(6)).toBe(3);
  expect(failures(6,false)).toBe(0);
});

test("a skill item's third pick participates only when the second menu is filled", () => {
  const doc = parseXml(compile(items));
  const item = doc.one("thing",{id:"ioPatSkill"});
  const procedures = doc.procedures;
  const render = script(item.one("eval",{phase:"Render"}).text,"Render",procedures);
  const duplicate = item.one("evalrule",{message:"3rd skill should be different from 1st one"});
  const ride = {name:"Ride"};
  function show(second:boolean) {
    const options = {tags:["Hero.EqpHBand"],skills:{
      gInnaSkl1:ride,...(second && {gInnaSkl2:{name:"Swim"}}),gInnaSkl3:ride,
    }};
    const fields = {usrIndex:5,livename:""};
    render(fields,options);
    return [fields.livename,valid(duplicate.text,fields,options)];
  }
  expect(show(false)).toEqual(["Headband of Ride +5",true]);
  expect(show(true)).toEqual(["Headband of Ride, Swim and Ride +5",false]);
});
