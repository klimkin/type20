import { expect, test } from "bun:test";
import { compile } from "type20/herolab";
import * as pf from "type20/pf1";

const identity = { id: "pBadInputs", name: "Adjustment trial" };
const effect = pf.add(pf.checks.will, 1);

// docs/adjustments.md: computed lists use the same slots as literal lists.
test("dynamic input lists enforce each control limit independently", () => {
  const build = (inputs: pf.Control[]) => compile(pf.adjustment({ ...identity, inputs, effects: [effect] }));
  const full = [pf.choose(pf.hero.skills), pf.text(), pf.counter(), pf.chooseDefinition(pf.components.races), pf.text()];
  expect(() => build(full)).not.toThrow();
  expect(() => build([...full, pf.choose(pf.hero.weapons)])).toThrow(/two selections/);
  expect(() => build([...full, pf.text()])).toThrow(/two text inputs/);
  expect(() => build([...full, pf.counter()])).toThrow(/one adjustment counter/);
});

test("adjustment options reject one invalid value after a successful direct build (docs/commands.md)", () => {
  const build = (changes: object) => compile(pf.adjustment({ ...identity, effects: [effect], ...changes }));
  expect(() => build({})).not.toThrow();
  for (const [key, value] of [
    ["id", undefined], ["name", undefined], ["help", false], ["effects", "Will"], ["grants", {}],
    ["requirements", false], ["inputs", {}], ["profiles", "one"], ["exclusive", 1],
    ["placement", "unknown"], ["category", "unknown"], ["initiallyEnabled", "yes"],
  ] as const) expect(() => build({ [key]: value })).toThrow(new RegExp(key + "|record ID"));
  expect(() => build({ effects: [] })).toThrow(/Empty adjustment/);
});

test("attached actors and profiles reject malformed nested options (docs/commands.md)", () => {
  const build = (changes: object) => compile(pf.adjustment({ ...identity, effects: [effect], ...changes }));
  expect(() => build({ minion: { id: "familiar" } })).not.toThrow();
  expect(() => build({ profiles: [{ id: "tOnly", name: "Only", effects: [effect] }] })).not.toThrow();
  for (const minion of [{}, { id: false }, { id: "bad id" }, { id: "familiar", race: {} }, { id: "familiar", race: { input: {}, directSpeeds: "fly" } }])
    expect(() => build({ minion })).toThrow(/(id|identifier|input|directSpeeds)/);
  for (const profile of [{ id: "tOnly" }, { id: "tOnly", name: false }, { id: "tOnly", name: "Only", effects: "Will" }, { id: "tOnly", name: "Only", grants: {} }])
    expect(() => build({ profiles: [profile] })).toThrow(/(name|effects|grants)/);
});

test("activation instances reject empty lists, duplicate parameters and malformed labels (docs/commands.md)", () => {
  const build = (instances: unknown) => compile(pf.adjustment({ ...identity, grants: [pf.activations({
    id: "aInstances", name: "Instances", instances: instances as never, effects: value => [pf.add(pf.checks.will, value)],
  })] }));
  expect(() => build([{ value: 1, label: "One" }, { value: 2, label: "Two" }])).not.toThrow();
  for (const [value, message] of [
    [undefined, /instances/], [null, /instances/], ["one", /instances/], [[], /instances/],
    [[{ value: 1 }], /label/], [[{ label: "One" }], /value/], [[{ value: 1, label: false }], /label/],
    [[{ value: 1, label: "" }], /label/], [[{ value: 0.5, label: "Half" }], /integer/],
    [[{ value: 1, label: "One" }, { value: 1, label: "Again" }], /distinct/],
  ] as const) expect(() => build(value)).toThrow(message);
});

test("reusable ability and resource builders reject missing fields and invalid limits (docs/commands.md)", () => {
  for (const builder of [pf.ability, pf.activation]) {
    const build = (changes: object) => compile(pf.adjustment({ ...identity, grants: [builder({ id: "aInput", name: "Input", effects: [effect], ...changes })] }));
    expect(() => build({})).not.toThrow();
    for (const [key, value] of [["effects", undefined], ["effects", false], ["name", undefined], ["help", []]])
      expect(() => build({ [key as string]: value })).toThrow(new RegExp(String(key)));
  }
  const resource = (daily: unknown) => compile(pf.adjustment({ ...identity,
    grants: [pf.resource({ id: "tInput", name: "Input uses", daily: daily as never })] }));
  expect(() => resource(1)).not.toThrow();
  for (const daily of [undefined, null, "one", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => resource(daily)).toThrow(/daily/);
});

test("grants refuse records of the wrong kind before compiling (docs/commands.md)", () => {
  const build = (grant: unknown) => compile(pf.adjustment({ ...identity, grants: [grant as never] }));
  expect(() => build(pf.abilities.scent)).not.toThrow();
  for (const grant of [null, undefined, false, [], pf.skills.fly, pf.creatureTypes.animal, { kind: "unknown", id: "xTrial" }])
    expect(() => build(grant)).toThrow(/grant|reference/);
});

test("profile catalogs reject empty entries and competing selection menus (docs/commands.md)", () => {
  const profile = { id: "tChoice", name: "Choice", effects: [effect] };
  const build = (changes: object) => compile(pf.adjustment({ ...identity, profiles: [profile], ...changes }));
  expect(() => build({})).not.toThrow();
  for (const [changes, message] of [
    [{ profiles: [] }, /Empty profile catalog/],
    [{ profiles: [{ id: "tChoice", name: "Choice" }] }, /Empty profile/],
    [{ profiles: [profile, profile] }, /Duplicate/],
    [{ inputs: [pf.choose(pf.hero.skills)] }, /Profiles own the selection menu/],
    [{ exclusive: "bad tag" }, /identifier/],
  ] as const) expect(() => build(changes)).toThrow(message);
});

test("attached race catalogs reject empty and duplicate choices (docs/commands.md)", () => {
  const build = (races: readonly string[], modes: Parameters<typeof pf.chooseRaceActor>[2] = []) => {
    const actor = pf.chooseRaceActor("familiar", races, modes);
    return compile(pf.adjustment({ ...identity, minion: actor.minion, inputs: actor.inputs, effects: [effect] }));
  };
  expect(() => build(["rOwl", "rCat"], ["fly"])).not.toThrow();
  for (const [races, message] of [[[], /race choices/], [["rOwl", "rOwl"], /Duplicate race/], [["bad race"], /bad race/]] as const)
    expect(() => build(races)).toThrow(message);
  expect(() => build(["rOwl"], ["levitate" as never])).toThrow(/movement.*levitate/);
});
