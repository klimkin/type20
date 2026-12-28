import { expect, test } from "bun:test";
import {
  ability, activation, add, adjustment, above, bonusOf, catalog, characterLevel, checks, choose, chooseDefinition, components, effectPools, feat, hero, knowledge, luck, morale, when,
  all, any, appendDescription, equal, join, nameOf, savedCounters, sequenceOf, skillBonus, spellAdjustment, text, title, where, type Action, type Choice, type Control,
} from "type20/pf1";
import { program as p, select } from "type20/core";
import { incompatibilities, saveLayout } from "../tools/save-compatibility";

const root = { id: "pSlots", name: "Slots", effects: [add(checks.attack, 1)] };
const snapshot = (...inputs: Control[]) => saveLayout(adjustment({ ...root, inputs }));
const changes = (a: ReturnType<typeof saveLayout>, b: ReturnType<typeof saveLayout>) =>
  incompatibilities({ fixture: a }, { fixture: b }).join("\n");

test("an ID change or reordered selection cannot silently reuse a saved slot", () => {
  const skill = choose(hero.skills), weapon = choose(hero.weapons);
  expect(changes(snapshot(), saveLayout(adjustment({ ...root, id: "pOther" })))).toContain("pSlots");
  expect(changes(snapshot(weapon, skill), snapshot(skill, weapon))).toMatch(/menu 1.*YourWep.*Skill/);
  expect(changes(snapshot(skill), snapshot(chooseDefinition(components.skills)))).toContain("menu 1");
  expect(changes(snapshot(skill), snapshot(skill, weapon))).toBe("");
  expect(changes(snapshot(), saveLayout(adjustment({ ...root, name: "New label" })))).toBe("");
});

const adjustmentSlots = (inputs: Choice[], effects: Action[]) => saveLayout(adjustment({ ...root, inputs, effects }));
const featSlots = (inputs: NonNullable<Parameters<typeof feat>[0]["inputs"]>, effects: Action[] = root.effects) =>
  saveLayout(catalog({ name: "Training", records: [feat({ ...root, id: "fSlots", inputs, effects })] }));

test("feat menus preserve the selection order, filters and existing slots", () => {
  const weapon = choose(hero.weapons), skill = choose(hero.skills);
  const both = featSlots([weapon, skill]);
  const swapped = changes(both, featSlots([skill, weapon]));
  expect(swapped).toMatch(/fSlots\/menu 1.*BaseWep.*BaseSkill/);
  expect(swapped).toMatch(/fSlots\/menu 2.*BaseSkill.*BaseWep/);
  expect(changes(both, featSlots([weapon]))).toMatch(/menu 2.*missing/);
  expect(changes(featSlots([weapon]), both)).toBe("");
  expect(changes(both, featSlots([weapon, choose(where(hero.skills, knowledge))]))).toMatch(/menu 2.*SkCatKnow/);
});

test("two identical skill menus preserve which one supplies the value", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const effects = [add(skillBonus(b), bonusOf(skillBonus(a)))];
  const first = saveLayout(adjustment({ ...root, inputs: [a, b], effects }));
  const second = saveLayout(adjustment({ ...root, inputs: [b, a], effects }));
  expect(changes(first, second)).toContain("menu roles");
  expect(changes(featSlots([a, b], effects), featSlots([b, a], effects))).toContain("menu roles");
});

test("identical menus distinguish conditional awards of the same amount", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const first = when(above(characterLevel, 3), add(skillBonus(a), 1));
  const second = add(skillBonus(b), 1);
  for (const slots of [adjustmentSlots, featSlots]) {
    const original = slots([a, b], [first, second]);
    expect(changes(original, slots([b, a], [first, second]))).toContain("menu roles");
    expect(changes(original, slots([a, b], [second, first]))).toBe("");
  }
  const child = activation({ id: "aScout", name: "Scout", effects: [first, second] });
  const layout = (...inputs: Choice[]) => saveLayout(adjustment({ ...root, inputs, grants: [child] }));
  expect(changes(layout(a, b), layout(b, a))).toContain("menu roles");
});

test("compound predicates follow the saved choice even when effects are reordered", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const childSlots = (inputs: Choice[], effects: Action[]) => saveLayout(adjustment({
    ...root, inputs, grants: [activation({ id: "aScout", name: "Scout", effects })],
  }));
  const level = (n: number) => equal(characterLevel, n);
  const normal = when(any(level(2), level(9)), add(skillBonus(a), 1));
  const reversed = when(any(level(9), level(2)), add(skillBonus(a), 1));
  expect(changes(featSlots([a, b], [normal]), featSlots([a, b], [reversed]))).toBe("");
  for (const condition of [
    (n: number) => any(level(n), level(9)),
    (n: number) => all(above(characterLevel, 1), level(n)),
    (n: number) => any(level(9), all(above(characterLevel, 1), level(n))),
  ]) {
    const first = when(condition(2), add(skillBonus(a), 1));
    const second = when(condition(5), add(skillBonus(b), 1));
    for (const slots of [adjustmentSlots, featSlots, childSlots]) {
      const original = slots([a, b], [first, second]);
      expect(changes(original, slots([b, a], [second, first]))).toContain("menu roles");
      expect(changes(original, slots([a, b], [second, first]))).toBe("");
    }
  }
});

test("compound guards also distinguish saved text inputs", () => {
  const a = text(), b = text();
  const first = when(any(equal(characterLevel, 2), equal(characterLevel, 9)), appendDescription(a));
  const second = when(any(equal(characterLevel, 5), equal(characterLevel, 9)), appendDescription(b));
  const layout = (inputs: Control[], effects: Action[]) => saveLayout(adjustment({ ...root, inputs, effects }));
  const original = layout([a, b], [first, second]);
  expect(changes(original, layout([b, a], [second, first]))).toContain("text roles");
  expect(changes(original, layout([a, b], [second, first]))).toBe("");
});

test("identical menus retain their roles in abilities and activations", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  for (const grant of [ability, activation]) {
    const layout = (inputs: Choice[], amount = 1) => saveLayout(adjustment({
      ...root, inputs, grants: [grant({ id: "aScout", name: "Scout",
        effects: [add(skillBonus(a), amount), add(skillBonus(b), 5)] })],
    }));
    expect(changes(layout([a, b]), layout([b, a]))).toContain("menu roles");
    expect(changes(layout([a, b]), layout([a, b], 2))).toBe("");
  }
});

test("saved text slots follow the way the rule uses them, including child abilities", () => {
  const first = text(), second = text();
  const label = title(join(first, " vs ", second));
  for (const child of [false, true]) {
    const layout = (...inputs: Control[]) => saveLayout(adjustment({ ...root, inputs,
      ...(child ? { grants: [ability({ id: "aName", name: "Name", effects: [label] })] } : { effects: [label] }),
    }));
    const both = layout(first, second);
    expect(changes(both, layout(second, first))).toContain("text roles");
    expect(changes(both, layout(first, choose(hero.skills), second))).toBe("");
  }
  expect(changes(snapshot(first, second), snapshot(first))).toMatch(/text 2.*missing/);
  expect(changes(snapshot(first), snapshot(first, second))).toBe("");
  expect(changes(snapshot(first), snapshot(text("New default")))).toBe("");
  const a = text("Fire"), b = text("Ice");
  expect(changes(snapshot(a, b), snapshot(b, a))).toContain("text roles");
});

test("scripted else and elseif bindings retain every preceding condition", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const branches = (field: string, id: string, mode: "else" | "elseif" | "text") => {
    const control = p.increase(p.numberField("Bonus", p.child("svWill")), 1);
    const award = mode === "text" ? p.append(p.state.name, p.textField(field)) :
      p.increase(p.numberField("Bonus", p.selection(field).chosen), 3);
    const guard = p.present(p.childLives(p.hero, id));
    return mode === "elseif"
      ? p.cases([[guard, [control]], [p.present(p.state.index), [award]]])
      : p.when(guard, [control], [award]);
  };
  for (const mode of ["else", "elseif", "text"] as const) {
    const layout = (swap: boolean, reverse: boolean) => {
      const slots = mode === "text" ? ["pSource", "pDuration"] : ["pChosen", "pChosen2"];
      if (swap) slots.reverse();
      const steps = ["fDodge", "fMobility"].map((id, i) => branches(slots[i]!, id, mode));
      return saveLayout(adjustment({ ...root, inputs: mode === "text" ? [text(), text()] : [a, b],
        programs: [p.on("checkModifiers", reverse ? steps.reverse() : steps)] }));
    };
    const original = layout(false, false);
    expect(changes(original, layout(true, false))).toContain(mode === "text" ? "text roles" : "menu roles");
    expect(changes(original, layout(false, true))).toBe("");
  }
});

test("ordinary effects never hide a separate scripted award on a saved menu", () => {
  const a = choose(hero.skills), b = choose(hero.skills), inputs = [a, b] as const;
  const effects = [add(skillBonus(a), 1)];
  const award = (field: string) => p.on("checkModifiers", [
    p.increase(p.numberField("Bonus", p.selection(field).chosen), 3),
  ]);
  for (const channel of ["programs", "setup"] as const) {
    const layout = (field: string, actions: Action[]) => saveLayout(adjustment({
      ...root, inputs, effects: actions, [channel]: [award(field)],
    }));
    const original = layout("pChosen", effects);
    expect(changes(original, layout("pChosen2", effects))).toContain("menu roles");
    expect(changes(layout("pChosen", []), original)).toBe("");
  }
  const training = (slot: number) => saveLayout(catalog({ name: "Training", records: [
    feat({ ...root, id: "fSlots", inputs, effects, programs: [award("usrChosen" + slot)] }),
  ] }));
  expect(changes(training(1), training(2))).toContain("menu roles");
});

test("child effects, daily uses and definition choices retain explicit program bindings", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const scout = activation({ id: "aScout", name: "Scout", effects: [add(skillBonus(a), 1)] });
  const first = chooseDefinition(components.weapons), second = chooseDefinition(components.weapons);
  const layouts = (slot: 1 | 2) => {
    const show = (s: p.Selection) => p.on("display", [p.append(p.state.name, p.displayName(s.chosen))]);
    const programs = [show(p.selection(slot === 1 ? "pChosen" : "pChosen2"))];
    return [
      saveLayout(adjustment({ ...root, inputs: [a, b], grants: [scout], programs })),
      saveLayout(adjustment({ ...root, inputs: [first, second], effects: [title(nameOf(first))], programs })),
      saveLayout(catalog({ name: "Training", records: [feat({ ...root, id: "fSlots", inputs: [a, b],
        uses: { count: bonusOf(skillBonus(a)), per: "day" }, programs: [show(p.state.choice(slot))] })] })),
    ];
  };
  const moved = layouts(2);
  layouts(1).forEach((before, i) => expect(changes(before, moved[i]!)).toContain("menu roles"));
});

test("scripted text has a saved role even without ordinary text effects", () => {
  const source = text(), duration = text();
  for (const channel of ["programs", "setup"] as const) for (const effects of [[], [appendDescription(source)]]) {
    const layout = (field: string) => saveLayout(adjustment({
      ...root, inputs: [source, duration], effects,
      [channel]: [p.on("display", [p.set(p.state.name, p.textField(field))])],
    }));
    expect(changes(layout("pSource"), layout("pDuration"))).toContain("text roles");
  }
});

test("validations and presence checks retain the menu they test", () => {
  const inputs = [choose(hero.skills), choose(hero.skills)];
  for (const check of [
    (s: p.Selection) => p.required(s, "Choose a skill"),
    (s: p.Selection) => p.requireThat("Choose", p.present(s.selected)),
    (s: p.Selection) => p.prerequisite("Trained", p.present(p.numberField("Bonus", s.chosen))),
    (s: p.Selection) => p.on("initialize", [p.stopIf(p.absent(s.selected))]),
  ]) {
    const layout = (field: string) => saveLayout(adjustment({ ...root, inputs, setup: [check(p.selection(field))] }));
    expect(changes(layout("pChosen"), layout("pChosen2"))).toContain("menu roles");
  }
});

test("repeated awards cannot reuse a single matching saved binding", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const first = add(skillBonus(a), 1), second = add(skillBonus(b), 1);
  for (const layout of [adjustmentSlots, featSlots]) {
    const original = layout([a, b], [first, second, first]);
    expect(changes(original, layout([b, a], [first, second, first]))).toContain("menu roles");
    expect(changes(original, layout([a, b], [second, first, first]))).toBe("");
    expect(changes(original, layout([a, b], [add(skillBonus(a), 2), second, first]))).toBe("");
    expect(changes(original, layout([a, b], [first, second, first, second]))).toBe("");
    const distinct = layout([a, b], [first, add(skillBonus(b), 2)]);
    expect(changes(distinct, layout([b, a], [first, add(skillBonus(b), 2)]))).toContain("menu roles");
  }
  const x = text(), y = text();
  const labels = (extra: typeof x) => saveLayout(adjustment({ ...root, inputs: [x, y],
    effects: [appendDescription(x), appendDescription(y), appendDescription(extra)] }));
  expect(changes(labels(x), labels(y))).toContain("text roles");
});

test("sequence steps distinguish identical awards on either side of a read", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const first = add(skillBonus(a), 1), second = add(skillBonus(b), 1);
  const read = add(checks.will, bonusOf(skillBonus(a)));
  const independent = add(checks.reflex, 1);
  for (const layout of [adjustmentSlots, featSlots]) {
    const sequence = sequenceOf(first, read, second);
    const original = layout([a, b], [independent, sequence]);
    expect(changes(original, layout([a, b], [sequence, independent]))).toBe("");
    for (const reordered of [sequenceOf(independent, first, read, second), sequenceOf(first, independent, read, second)])
      expect(changes(original, layout([a, b], [reordered]))).toBe("");
    expect(changes(original, layout([a, b], [independent, sequenceOf(second, read, first)]))).toContain("menu roles");
  }
  const x = text(), y = text();
  const nested = (...inputs: Control[]) => saveLayout(adjustment({ ...root, inputs, effects: [
    sequenceOf(independent, when(above(characterLevel, 1), sequenceOf(appendDescription(x), appendDescription(y)))),
  ] }));
  expect(changes(nested(x, y), nested(y, x))).toContain("text roles");
});

test("saved rows keep each target, modifier and lifetime together", () => {
  const will = { target: checks.will, effect: luck(2).persistent() };
  const reflex = { target: checks.reflex, effect: luck(1).persistent() };
  const charge = { ...will, effect: luck(2).consumable() };
  const layout = (...onAdd: (typeof will | typeof reflex | typeof charge)[]) =>
    saveLayout(spellAdjustment({ id: root.id, source: { name: root.name }, endWhen: "manual", onAdd }));
  const original = layout(will, reflex);
  expect(changes(original, layout(reflex, will))).toBe("");
  expect(changes(original, layout(charge, reflex))).toContain("row");
  expect(changes(original, layout({ ...will, effect: reflex.effect }, { ...reflex, effect: will.effect }))).toContain("row");
  expect(changes(layout(will, charge), layout(charge, will))).toBe("");
  expect(changes(layout(will, charge), layout(will, will))).toContain("consumable");
});

test("saved cells retain their meaning even when the storage length stays the same", () => {
  const counters = (...labels: string[]) =>
    saveLayout(adjustment({ ...root, editor: savedCounters("Ztest", ...labels).editor }));
  expect(changes(counters("Hit","Miss"), counters("Miss","Hit"))).toContain("counters");
  function pools(version: string, reverse = false) {
    const targets = [checks.will, checks.attack];
    if (reverse) targets.reverse();
    return saveLayout(spellAdjustment({
      id: root.id, source: { name: root.name }, endWhen: "manual",
      layout: effectPools("Ztest", { title: "Charges", instructions: "Spend", storage: { version } }),
      onAdd: targets.map(target => ({ target, effect: luck(1).consumable() })),
    }));
  }
  expect(changes(pools("P1"), pools("P2"))).toContain("storage");
  expect(changes(pools("P1"), pools("P1", true))).toContain("pools");
});

test("adding a second identical menu preserves the first binding across independent effect reordering", () => {
  const a = choose(hero.skills), b = choose(hero.skills);
  const first = add(skillBonus(a), 1), second = add(skillBonus(b), 5);
  for (const slots of [adjustmentSlots, featSlots]) {
    const one = slots([a], [first]), both = slots([a, b], [first, second]);
    expect(changes(one, both)).toBe("");
    expect(changes(one, slots([b, a], [first]))).toContain("menu roles");
    expect(changes(both, slots([a, b], [second, first]))).toBe("");
    expect(changes(both, slots([b, a], [second, first]))).toContain("menu roles");
  }
});

test("changing a bonus leaves distinct weapon and skill choices intact", () => {
  const weapon = choose(hero.weapons), skill = choose(hero.skills);
  for (const slots of [adjustmentSlots, featSlots]) {
    const plain = slots([weapon, skill], [add(skillBonus(skill), 2)]);
    const typed = slots([weapon, skill], [add(skillBonus(skill), morale(2))]);
    expect(changes(plain, typed)).toBe("");
    expect(changes(typed, slots([skill, weapon], [add(skillBonus(skill), 2)]))).toContain("menu 1");
  }
});

test("changing the effect of a single menu leaves its saved choice intact", () => {
  const a = choose(hero.skills);
  for (const slots of [adjustmentSlots, featSlots]) {
    const plain = slots([a], [add(skillBonus(a), 2)]);
    const typed = slots([a], [add(skillBonus(a), morale(2))]);
    expect(changes(plain, typed)).toBe("");
    expect(changes(typed, plain)).toBe("");
  }
});

test("tracker saves keep the meaning of each choice and active use", () => {
  const options = ["ONE","TWO"].map(input => ({input,tags:[],effect:luck(1).consumable()}));
  function snapshotFor(inputs = options,policy: Parameters<typeof effectPools>[1] = {}) {
    return saveLayout(spellAdjustment({id:"pSave",source:{name:"Save"},endWhen:"manual",
      layout:effectPools("Save",policy),
      onAdd:[{target:checks.will,effect:select(inputs)},{target:checks.will,effect:luck(1).consumable()}],
    }));
  }
  const original = snapshotFor();
  expect(changes(original,snapshotFor([...options].reverse()))).toMatch(/choice 1.*ONE.*TWO/);
  expect(changes(original,snapshotFor(options.slice(0,1)))).toMatch(/choice 2.*missing/);
  expect(changes(original,snapshotFor([...options,{...options[0]!,input:"THREE"}]))).toBe("");
  expect(changes(original,snapshotFor(options,{policy:{spendOn:"deactivate",cost:1}}))).toBe("");
  for (const policy of [{spendOn:"activate"},{cost:2},{disabled:"release"},{concurrency:"independent"}] as const) {
    const changed = snapshotFor(options,{policy});
    expect(changes(original,changed)).toContain("activation policy");
    expect(changes(changed,original)).toContain("activation policy");
  }
});
