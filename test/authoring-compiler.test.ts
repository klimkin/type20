import { expect, test } from "bun:test";
import { modifier, program as p } from "type20/core";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";
import { at } from "../src/compiler/program";

const identity = { id: "pCompIn", name: "Compiler input" };
const build = (...programs: p.Program[]) => compile(pf.adjustment({ ...identity, programs }));
const actions = (...effects: p.Effect[]) => build(p.on("checkModifiers", effects));
const check = p.eq(1, 1);

test("DSL draws validate count, replacement and branch options before output (docs/commands.md)", () => {
  const row = { target: pf.checks.will, effect: pf.luck(1).consumable() };
  const draw = (options: object) => compile(pf.spellAdjustment({ id: identity.id, source: { name: identity.name },
    endWhen: "manual", onAdd: pf.draw([1, 2], 1, { replacement: false, ...options }).map(() => row) }));
  expect(() => draw({})).not.toThrow();
  for (const replacement of [undefined, null, "false", 0]) expect(() => draw({ replacement })).toThrow(/replacement/);
  const native = (options: object) => compile(pf.spellAdjustment({ id: identity.id, source: { name: identity.name },
    endWhen: "manual", onAdd: pf.drawNative({ source: pf.components.races, from: "definitions", count: 1,
      replacement: false, ...options }).classify([], row) }));
  expect(() => native({})).not.toThrow();
  for (const count of [undefined, null, "one", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => native({ count })).toThrow(/count/);
  for (const from of [undefined, null, "unknown", 1]) expect(() => native({ from })).toThrow(/(from|source)/);
  expect(() => native({ observe: false })).toThrow(/observe/);
  const base = { key: "B", label: "Bonus", field: "Bonus", operation: "add", delta: 1 } as const;
  expect(() => modifier(base)).not.toThrow();
  for (const [key, value] of [["key", undefined], ["label", 1], ["field", false], ["operation", undefined], ["delta", null]] as const)
    expect(() => modifier({ ...base, [key]: value } as never)).toThrow(new RegExp(key));
});

test("lifecycle options validate guards and nested effect lists (docs/commands.md)", () => {
  const cycle = { requested: check, active: check, idle: check, activate: [p.stop], deactivate: [p.stop] };
  const lifecycle = (changes: object) => actions(...p.lifecycle({ ...cycle, ...changes }));
  expect(() => lifecycle({})).not.toThrow();
  for (const key of ["requested", "active", "idle"])
    for (const value of [null, false, 1, "yes", {}])
      expect(() => lifecycle({ [key]: value })).toThrow(new RegExp(key));
  for (const key of ["activate", "deactivate", "canActivate"])
    expect(() => lifecycle({ [key]: false })).toThrow(new RegExp(key));
  for (const [key, value, message] of [["resume", {}, /pending/], ["reset", {}, /requested/],
    ["available", {}, /exhausted/], ["resume", { pending: check, effects: false }, /effects/],
    ["canActivate", [false], /canActivate/]] as const) expect(() => lifecycle({ [key]: value })).toThrow(message);
  const init = (changes: object) => actions(...p.initializeOrReset({ fresh: check, initialize: [p.stop], ...changes }));
  expect(() => init({})).not.toThrow();
  for (const [changes, message] of [[{ fresh: false }, /fresh/], [{ initialize: false }, /initialize/],
    [{ restore: {} }, /restore/], [{ reset: {} }, /skipWhen/], [{ reset: { skipWhen: false } }, /skipWhen/]] as const)
    expect(() => init(changes)).toThrow(message);
});

test("field APIs reject invalid identifiers, targets and storage representations (docs/property-testing.md Compiler checks)", () => {
  expect(() => actions(p.set(p.state.value(), p.numberField("Bonus", p.self)))).not.toThrow();
  for (const field of [undefined, null, "", "bad field", "a".repeat(21)])
    expect(() => actions(p.set(p.state.value(), p.numberField(field as never)))).toThrow(/record ID/);
  for (const target of [null, false, 1, "hero", {}])
    expect(() => actions(p.set(p.state.value(), p.numberField("Bonus", target as never)))).toThrow(/target/);
  for (const action of [p.set(p.state.value(), p.numberField("Notes")), p.set(p.state.name, p.textField("Bonus")),
    p.set(p.textField("name"), "Changed"), p.set(p.state.value(), p.tableNumber(p.self, "pModeTable", 0))])
    expect(() => actions(action)).toThrow(/(storage|read-only)/);
});

test("indexed collections reject impossible layouts and out-of-range cells (docs/commands.md)", () => {
  expect(() => actions(p.set(p.state.name, p.indexed(p.state.notes, 3, 2, 1).at(2)))).not.toThrow();
  for (const key of ["count", "width", "start"] as const)
    for (const value of [null, "one", -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      const spec = { count: 3, width: 1, start: 0, [key]: value };
      expect(() => p.indexed(p.state.notes, spec.count as never, spec.width as never, spec.start as never)).toThrow(/layout/);
    }
  for (const index of [-1, 3, 0.5, NaN]) expect(() => p.indexed(p.state.notes, 3).at(index)).toThrow(/Index/);
  for (const count of [0, -1, 0.5, NaN]) expect(() => p.replaceCell(p.state.notes, count, 0, "A")).toThrow(/cell/);
  for (const index of [-1, 3, 0.5, NaN]) expect(() => p.replaceCell(p.state.notes, 3, index, "A")).toThrow(/cell/);
  const cursor = p.local("cursor");
  expect(() => actions(p.declare(cursor), p.range(cursor, 0, 2, [p.stop]))).not.toThrow();
  for (const [first, last] of [[2, 1], [0.5, 2], [0, Infinity]])
    expect(() => p.range(cursor, first!, last!, [p.stop])).toThrow(/bounds/);
});

test("sampling options reject invalid counts, origins and policies (docs/commands.md)", () => {
  const sample = (changes: object) => actions(...p.sample({ size: 3, count: 2, replacement: false, ...changes }, () => [p.stop]));
  expect(() => sample({})).not.toThrow();
  for (const key of ["size", "count"])
    for (const value of [undefined, null, "two", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
      expect(() => sample({ [key]: value })).toThrow(/(size|count)/);
  expect(() => sample({ count: 4 })).toThrow(/count/);
  expect(() => sample({ replacement: "false" })).toThrow(/replacement/);
  const native = (changes: object) => actions(...p.sampleNative({ source: "BaseRace", from: "definitions",
    count: 1, replacement: false, ...changes }, () => [p.stop]));
  expect(() => native({})).not.toThrow();
  for (const count of [undefined, null, "one", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => native({ count })).toThrow(/count/);
  expect(() => native({ from: "unknown" })).toThrow(/source/);
  expect(() => native({ insufficient: false })).toThrow(/insufficient/);
});

test("counter options and alphabets reject invalid values without type checking (docs/commands.md)", () => {
  const control = { kind: "counter", min: 0, max: 2, initial: 1 } as const;
  const counter = (changes: object) => {
    const input = { ...control, ...changes } as never;
    return compile(pf.adjustment({ ...identity, inputs: [input], effects: [pf.add(pf.checks.will, input)] }));
  };
  expect(() => counter({})).not.toThrow();
  for (const key of ["min", "max", "initial"])
    for (const value of [undefined, null, "one", 0.5, Number.MAX_SAFE_INTEGER + 1])
      expect(() => counter({ [key]: value })).toThrow(new RegExp(key));
  expect(() => counter({ min: 2, max: 1 })).toThrow(/range/);
  expect(() => counter({ initial: 3 })).toThrow(/range/);
  expect(() => p.counterCodec("0123")).not.toThrow();
  for (const alphabet of ["", "0", "011", "123", "01a", null, 1])
    expect(() => p.counterCodec(alphabet as never)).toThrow(/alphabet/);
});

test("program stages, indices, priorities and tests validate before output (docs/commands.md)", () => {
  expect(() => build(at({ phase: "First", priority: 1 }, [p.stop], { index: 1 }))).not.toThrow();
  for (const priority of [null, "one", 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => build(at({ phase: "First", priority: priority as never }, [p.stop]))).toThrow(/priority/);
  for (const index of [null, "one", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => build(at({ phase: "First" }, [p.stop], { index: index as never }))).toThrow(/index/);
  expect(() => build(p.on("unknown" as never, [p.stop]))).toThrow(/stage/);
  for (const message of [undefined, null, false, "", " "])
    expect(() => build(p.validate(message as never, [check]))).toThrow(/message/);
  // @ts-expect-error Unchecked calls must still validate the condition list.
  expect(() => build(p.validate("Requires condition", []))).toThrow(/Empty validation/);
  for (const value of [undefined, null, false, 1, "yes", {}])
    expect(() => build(p.requireThat("Requires condition", value as never))).toThrow(/condition|test/);
});

test("query builders reject malformed collections, groups and filters (docs/commands.md)", () => {
  const query = (collection: unknown) => actions(p.forEachPick(collection as never, [p.stop]));
  expect(() => query(pf.components.weapons)).not.toThrow();
  for (const collection of [null, false, {}, { type: "weapon" }, { component: "BaseWep" },
    { ...pf.components.weapons, filters: "melee" }, { ...pf.components.weapons, filters: [{ type: "armor", group: "Helper", tag: "Equipped" }] }])
    expect(() => query(collection)).toThrow(/(Collection|filter)/);
  for (const groups of [null, false, [], { HasType: "tpAnimal" }, { HasType: [] }])
    expect(() => compile(pf.adjustment({ ...identity,
      inputs: [pf.chooseDefinition(pf.components.races, { groups: groups as never })], effects: [pf.add(pf.checks.will, 1)] })))
      .toThrow(/(groups|tags|filter)/);
});

test("raw catalog records reject malformed fields, tables and identities (docs/commands.md)", () => {
  const record = { component: "Feat", identity: { id: "fInputRaw", name: "Raw input" }, fields: { abValue: 1 } };
  const raw = (changes: object) => compile(pf.catalog({ name: "Raw input", records: [{ ...record, ...changes }] }));
  expect(() => raw({})).not.toThrow();
  for (const fields of [false, [], { abValue: NaN }, { abValue: true }, { "bad field": 1 }])
    expect(() => raw({ fields })).toThrow(/(fields|field|record ID)/);
  for (const tables of [false, [], { pModeTable: false }, { pModeTable: { "-1": "no" } }])
    expect(() => raw({ tables })).toThrow(/(tables|table|index)/);
  for (const identity of [{ id: "fInputRaw" }, { name: "Raw input" }, { id: "bad id", name: "Raw input" }])
    expect(() => raw({ identity })).toThrow(/(name|id|ID)/);
});

test("raw programs and procedures cannot bypass constructor validation (docs/commands.md)", () => {
  const valid = at({ phase: "First", priority: 1 }, [p.stop]);
  expect(() => build(valid)).not.toThrow();
  for (const [program, message] of [[null, /program/], [{ ...valid, kind: "unknown" }, /kind/],
    [{ ...valid, stage: {} }, /phase/], [{ ...valid, body: false }, /body/],
    [{ ...valid, options: { index: 0 } }, /index/], [{ ...valid, options: { leadingNewline: "yes" } }, /leadingNewline/]] as const)
    expect(() => build(program as never)).toThrow(message);
  const procedure = { id: "InputProc", context: "pick", body: [p.stop] } as const;
  const compileProcedure = (changes: object) => compile(pf.catalog({ name: "Procedure inputs",
    records: [pf.feat({ id: "fInputProc", name: "Procedure input" })], procedures: [{ ...procedure, ...changes }] }));
  expect(() => compileProcedure({})).not.toThrow();
  for (const [changes, message] of [[{ context: "unknown" }, /context/], [{ body: false }, /body/],
    [{ id: "bad id" }, /record ID/]] as const) expect(() => compileProcedure(changes)).toThrow(message);
});
