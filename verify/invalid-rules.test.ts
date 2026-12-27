import assert from "node:assert/strict";
import * as fc from "fast-check";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { property } from "./property";

const identity = { id: "xTrial", name: "Trial" };
const editor = pf.purchaseEditor({ id: "Boot", title: "Fit", panel: "Fit", template: "Skills",
  defaultSlot: "feet", excludedSlots: [] }, pf.selectionList({ target: "skill" }));
const render = (record: pf.CatalogRecord) => compile(pf.catalog({ name: "Trial", records: [record] }));
const positive = fc.integer({ min: 1, max: 100 });

// Only the edit bypasses TypeScript. Require a good build first and a
// domain error afterward so a crash or a broken fixture cannot pass.
function corrupt<T extends object>(input: T, build: (input: T) => string,
  owner: object, key: string, bad: unknown, diagnostic: RegExp) {
  build(input);
  Reflect.set(owner, key, bad);
  assert.throws(() => build(input), (error: unknown) =>
    error instanceof Error && error.constructor === Error && diagnostic.test(error.message));
}

property("a single bad option cannot silently change a valid catalog record", fc.record({
  n: positive, invalid: fc.constantFrom(-1, -Infinity, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 0.5),
  defect: fc.constantFrom("typo", "nested type", "flag", "reference", "replacement", "number", "price",
    "table", "cell", "fields", "tables", "grant"),
}), ({ n, invalid, defect }) => {
  const item = { identity: { ...identity }, editor, fields: { gCost: n }, tables: { scores: { 0: n } },
    appearance: { component: "Wondrous", type: "Wonder", school: "Enchant" } };
  const build = (value: typeof item) => render(pf.customMagicItem(value));
  const gear = { ...identity, cost: n, weight: n / 2, clothing: true };
  const equip = (value: typeof gear) => render(pf.gear(value));
  const feat = { ...identity, grants: [pf.feats.powerAttack], replaces: pf.feats.rapidShot };
  const train = (value: typeof feat) => render(pf.feat(value));
  switch (defect) {
    case "typo": return corrupt(item, build, item.appearance, "school" + n, "Illusion", /Unknown option: school/);
    case "nested type": return corrupt(item, build, item.appearance, "type", n, /text for type/);
    case "flag": return corrupt(gear, equip, gear, "clothing", String(n), /boolean for clothing/);
    case "reference": return corrupt(feat, train, feat.grants, "0", undefined, /reference|record to grant/);
    case "replacement": return corrupt(feat, train, feat, "replaces", undefined, /Missing replacement/);
    case "grant": return corrupt(feat, train, feat.grants, "0", pf.skills.fly, /reference.*skill/);
    case "number": {
      const belt = { ...identity, slot: "waist" as const, casterLevel: n };
      return corrupt(belt, value => render(pf.wondrousItem(value)), belt, "casterLevel", invalid, /caster level/);
    }
    case "price": return corrupt(gear, equip, gear, "cost", -n, /nonnegative cost/);
    case "fields": return corrupt(item, build, item, "fields", n, /fields.*dictionary/);
    case "tables": return corrupt(item, build, item, "tables", [n], /tables.*dictionary/);
    case "table": return corrupt(item, build, item.tables, "scores", [n], /scores.*dictionary/);
    case "cell": return corrupt(item, build, item.tables.scores, "0", String(n), /scores.*0/);
  }
});

property("nested expressions reject one misplaced value with its role and rule name", fc.record({
  n: positive, depth: fc.integer({ min: 1, max: 5 }), role: fc.constantFrom("amount", "label", "condition"),
  owner: fc.constantFrom("feat", "adjustment", "ability", "gear", "wondrous"),
}), ({ n, depth, role, owner }) => {
  const valid = { amount: n, label: "Level", condition: pf.atLeast(pf.characterLevel, 1) };
  const build = (values: typeof valid) => {
    let amount: Parameters<typeof pf.plus>[0] = values.amount;
    let condition = values.condition;
    for (let i = 0; i < depth; i++) {
      amount = pf.plus(n, amount);
      condition = pf.any(pf.equal(pf.characterLevel, i), condition);
    }
    const spec = { ...identity, effects: [pf.when(condition, pf.add(pf.checks.will, pf.morale(amount))),
      pf.title(pf.join("Trial ", values.label, pf.signed(n)))] };
    switch (owner) {
      case "adjustment": return compile(pf.adjustment(spec));
      case "feat": return render(pf.feat(spec));
      case "ability": return render(pf.racialAbility(spec));
      case "gear": return render(pf.gear({ ...spec, cost: 1, weight: 1 }));
      case "wondrous": return render(pf.wondrousItem({ ...spec, slot: "neck" }));
    }
  };
  const bad = { amount: String(n), label: n, condition: undefined };
  const reason = { amount: /Trial .*numeric expression/, label: /Trial .*label expression/, condition: /Trial .*condition/ };
  corrupt(valid, build, valid, role, bad[role], reason[role]);
});
