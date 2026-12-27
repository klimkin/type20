import { expect, test } from "bun:test";
import { compile, companion } from "type20/herolab";
import { adjustment, checks, counter, draw, effectPools, luck, spellAdjustment } from "type20/pf1";
import { program, select } from "type20/core";

const base = { id: "pTrial", source: { name: "Tracker trial" }, endWhen: "manual" as const };
const award = () => ({ target: checks.will, effect: luck(1).consumable() });
const rule = () => spellAdjustment({ ...base, source: { ...base.source }, layout: effectPools("Trial"), onAdd: [award(), award()] });

// Source: docs/trackers.md, counter editors list each consumable target once.
test("the counter editor accepts a custom order for one-use effects only", () => {
  const make = (options: Parameters<typeof effectPools>[1]) => spellAdjustment({
    ...base, layout: effectPools("Trial", options),
    onAdd: [award(), { target: checks.attack, effect: luck(1).consumable() }],
  });
  for (const build of [compile, companion]) {
    const bonusOrder = [checks.attack, checks.will];
    expect(() => build(make({ editor: "counters", bonusOrder }))).not.toThrow();
    expect(() => build(make({ bonusOrder }))).toThrow(/counters/);
    for (const order of [[checks.will], [checks.attack,checks.attack], [checks.skills,checks.attack]]) {
      expect(() => build(make({ editor: "counters", bonusOrder: order }))).toThrow(/bonusOrder/);
    }
    expect(() => build(make({ editor: "counters", policy: { cost: 2 } }))).toThrow(/one charge/);
    expect(() => build(make({ editor: "unknown" as never }))).toThrow(/Unknown tracker editor/);
  }
});

// Source: docs/commands.md, unchecked builds validate every option before writing.
test("tracker row validation rejects one malformed option in an otherwise valid rule", () => {
  expect(compile(rule())).toContain('id="pTrial"');
  // Unchecked constructors must retain a usable rule label too.
  expect(() => compile(spellAdjustment({ ...base, source: { name: 1 as never }, onAdd: [award()] })))
    .toThrow(/pTrial.*name.*1/);
  const cases: [readonly string[], unknown, string, string][] = [
    [["source", "name"], undefined, "name", "undefined"],
    [["source", "name"], 1, "name", "1"],
    [["source", "other"], "wrong", "other", "wrong"],
    [["batch", "count"], 0, "count", "0"],
    [["batch", "count"], undefined, "count", "undefined"],
    [["batch", "count"], NaN, "count", "NaN"],
    [["batch", "count"], Infinity, "count", "Infinity"],
    [["batch", "count"], -1, "count", "-1"],
    [["batch", "count"], 36, "count", "36"],
    [["batch", "count"], "2", "count", "2"],
    [["batch", "mode"], "unknown", "mode", "unknown"],
    [["batch", "pool"], [], "count", "[]"],
    [["batch", "pool"], "wrong", "pool", "wrong"],
    [["endWhen"], "unknown", "end", "unknown"],
    [["layout", "prefix"], "TooLong", "prefix", "TooLong"],
    [["layout", "reroll"], "wrong", "reroll", "wrong"],
    [["layout", "tracking", "policy"], { cost: 0 }, "cost", "0"],
    [["layout", "tracking", "policy"], { cost: 3 }, "cost", "3"],
    [["layout", "tracking", "policy"], { cost: "2" }, "cost", "2"],
    [["layout", "tracking", "policy"], { spendOn: "unknown" }, "spending", "unknown"],
    [["layout", "tracking", "policy"], { concurrency: "unknown" }, "concurrency", "unknown"],
    [["layout", "tracking", "policy"], { disabled: "unknown" }, "disabled", "unknown"],
    [["layout", "tracking", "storage"], { version: "wrong" }, "version", "wrong"],
    [["layout", "tracking", "storage"], { version: "P1", capacity: 2 }, "capacity", "2"],
    [["layout", "tracking", "storage"], { version: "P1", field: program.state.savedText("pDuration") }, "field", "pDuration"],
  ];
  for (const [path, value, option, token] of cases) {
    const bad = rule();
    let object: object = bad;
    for (const key of path.slice(0, -1)) object = Reflect.get(object, key);
    Reflect.set(object, path.at(-1)!, value);
    for (const build of [compile, companion]) {
      let message = "";
      try { build(bad); } catch (error) { message = String(error); }
      expect(message, path.join(".")).toContain("pTrial");
      expect(message.toLowerCase(), path.join(".")).toContain(option);
      expect(message, path.join(".")).toContain(token);
    }
  }
});

// Source: docs/dsl.md, selectors share guards; rows use printable keys and valid modifiers.
test("tracker calculations selectors guards and encoding reject malformed definitions", () => {
  const selected = () => select([{ tags: [], input: "SUN", effect: luck(1).consumable() }]);
  const cases: [string, unknown, string][] = [
    ["lifetime", "wrong", "lifetime"], ["lifetime", undefined, "lifetime"],
    ["operation", "wrong", "operation"],
    ["delta", 0, "delta"], ["delta", -1, "delta"], ["delta", 1.5, "delta"],
    ["delta", "1", "delta"], ["field", "Bad field", "ID"], ["key", "", "key"],
    ["key", undefined, "key"], ["label", undefined, "label"],
  ];
  for (const [key, value, option] of cases) {
    const bad = rule();
    Reflect.set(bad.batch.pool[0]!.effect, key, value);
    expect(() => compile(bad)).toThrow("pTrial");
    expect(() => compile(bad)).toThrow(option);
    expect(() => compile(bad)).toThrow(typeof value === "string" && !value.length ? '""' : String(value));
  }
  for (const [effect, option] of [
    [{ operation: "program", key: "Run", label: "Run", lifetime: "consumable", run: undefined }, "run"],
    [{ operation: "program", key: "Run", label: "Run", lifetime: "consumable", run: 1 }, "run"],
    [{ ...selected(), branches: [] }, "selector"],
    [{ ...selected(), branches: "wrong" }, "branches"],
    [{ ...selected(), branches: [{ tags: [], input: "sun", effect: luck(1).consumable() }] }, "uppercase"],
    [{ ...selected(), branches: [{ tags: ["Bad tag"], input: "SUN", effect: luck(1).consumable() }] }, "tag"],
    [{ ...selected(), branches: [{ tags: "wrong", input: "SUN", effect: luck(1).consumable() }] }, "tags"],
    [{ ...selected(), hints: { choice: "Sky" } }, "missing"],
  ] as const) {
    const bad = spellAdjustment({ ...base, layout: effectPools("Trial"), onAdd: [{ target: checks.will, effect: effect as never }] });
    expect(() => compile(bad)).toThrow("pTrial");
    expect(() => compile(bad)).toThrow(option);
  }
  for (const [effects, option] of [
    [[selected(), select([{ tags: [], input: "MOON", effect: luck(1).consumable() }])], "Inconsistent selector guards"],
    [[select([{ tags: [], effect: luck(1).consumable() }, { tags: [], effect: luck(2).consumable() }])], "Duplicate selector guard"],
  ] as const) {
    expect(() => compile(spellAdjustment({ ...base, layout: effectPools("Trial"),
      onAdd: effects.map(effect => ({ target: checks.will, effect })),
    }))).toThrow(option);
  }
});

// Source: docs/commands.md, editor options remain validated in direct primary and companion builds.
test("owner forms reject invalid prefixes counter lists and undeclared inputs", () => {
  const valid = () => adjustment({ id: "pOwner", name: "Owner trial", editor: { prefix: "Owner", labels: ["Food", "Water"] } });
  expect(compile(valid())).toContain('id="pOwner"');
  expect(companion(valid())).toBeDefined();
  for (const [editor, option] of [
    [{ prefix: "Owner", labels: [] }, "labels"],
    [{ prefix: "Owner", labels: ["Food", "Food"] }, "labels"],
    [{ prefix: "Owner", labels: [""] }, "labels"],
    [{ prefix: "Owner", labels: [1] }, "labels"],
    [{ prefix: "Owner", labels: "Food" }, "labels"],
    [{ prefix: "", labels: ["Food"] }, "prefix"],
    [{ prefix: "TooLong", labels: ["Food"] }, "prefix"],
    [{ prefix: 1, labels: ["Food"] }, "prefix"],
    [{ labels: ["Food"] }, "prefix"],
    [{ prefix: "Owner", labels: ["Food"], other: "bad" }, "other"],
    [{ prefix: "Owner", label: "Uses", input: counter({ min: 0, max: 9 }) }, "input"],
  ] as const) {
    const bad = valid();
    Reflect.set(bad, "editor", editor);
    for (const build of [compile, companion]) {
      let message = "";
      try { build(bad); } catch (error) { message = String(error); }
      expect(message).toContain("pOwner");
      expect(message.toLowerCase()).toContain(option);
    }
  }
});

// Source: docs/dsl.md and docs/trackers.md, rows require matching layouts, guards and stable encodings.
test("row layouts targets and saved tokens reject unsupported configurations", () => {
  const valid = () => spellAdjustment({ ...base,
    onAdd: [{ target: { ...checks.will, picks: [...checks.will.picks] }, effect: luck(1).consumable() }],
  });
  expect(compile(valid())).toContain('id="pTrial"');
  for (const [path, value, option] of [
    [["layout"], { childPrefix: "Child", tagPrefix: "Tag", labelPrefix: "#", kind: "unknown" }, "layout"],
    [["layout"], { childPrefix: "Child", tagPrefix: "Tag" }, "labelPrefix"],
    [["batch", "pool", "0", "target", "picks"], ["svWill", "svWill"], "picks"],
    [["batch", "pool", "0", "target", "picks"], [], "picks"],
    [["batch", "pool", "0", "target", "key"], "", "key"],
    [["batch", "pool", "0", "effect"], select([{ tags: [], input: "SUN", effect: luck(1).consumable() }]), "state"],
  ] as const) {
    const bad = valid();
    let object: object = bad;
    for (const key of path.slice(0, -1)) object = Reflect.get(object, key);
    Reflect.set(object, path.at(-1)!, value);
    expect(() => compile(bad)).toThrow("pTrial");
    expect(() => compile(bad)).toThrow(option);
  }
  const tooMany = spellAdjustment({ ...base,
    onAdd: draw(Array.from({ length: 1000 }, (_, i) => ({ key: "Target" + i, label: "Target " + i, picks: ["svWill"] })), 1, { replacement: false })
      .map(target => ({ target, effect: luck(1).consumable() })),
  });
  expect(() => compile(tooMany)).toThrow("pTrial");
  expect(() => compile(tooMany)).toThrow("Row encoding exhausted");
});

// Source: docs/trackers.md, rows store ten results and base-36 pools store thirty-five.
test("tracker storage accepts the documented limit and rejects the next draw count", () => {
  for (const [layout, maximum] of [[undefined, 10], [effectPools("Limit"), 35]] as const) {
    const make = (count: number) => spellAdjustment({ ...base, ...(layout && { layout }),
      onAdd: draw([award()], count, { replacement: true }).map(row => row),
    });
    expect(compile(make(maximum))).toContain('id="pTrial"');
    for (const build of layout ? [compile, companion] : [compile]) {
      expect(() => build(make(maximum + 1))).toThrow("pTrial");
      expect(() => build(make(maximum + 1))).toThrow("count");
      expect(() => build(make(maximum + 1))).toThrow(String(maximum + 1));
    }
  }
});
