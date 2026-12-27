import { checkShape } from "./identity";
import { absent, checkTest, loading, present, type Field, type Numeric, type Test } from "./expressions";
import { cases, decrease, increase, stop, stopIf, when, type Effects } from "./effects";

export function initializeOrReset(spec: {
  fresh: Test; restore?: Effects; initialize: Effects; reset?: { skipWhen: Test; validate?: Effects };
}) {
  checkShape(spec, { fresh: "value", restore: "array?", initialize: "array", reset: "value?" }, "Initialization");
  if (spec.reset !== undefined) checkShape(spec.reset, { skipWhen: "value", validate: "array?" }, "Reset");
  checkTest(spec.fresh, "Initialization fresh");
  if (spec.reset) checkTest(spec.reset.skipWhen, "Reset skipWhen");
  const { fresh,restore,initialize,reset } = spec;
  const skipLoad = stopIf(present(loading));
  return [
    when(fresh,restore?.length ? restore : [skipLoad],reset ? [stopIf(reset.skipWhen),...(reset.validate ?? [])] : [stop]),
    skipLoad,...initialize,
  ];
}

export type Lifecycle = {
  requested: Test; active: Test; idle: Test; activate: Effects; deactivate: Effects;
  resume?: { pending: Test; effects: Effects };
  reset?: { requested: Test; effects: Effects };
  available?: { exhausted: Test; effects: Effects };
  canActivate?: readonly Test[];
};

export function lifecycle(spec: Lifecycle): Effects {
  checkShape(spec, { requested: "value", active: "value", idle: "value", activate: "array", deactivate: "array",
    resume: "value?", reset: "value?", available: "value?", canActivate: "array?" }, "Lifecycle");
  if (spec.resume !== undefined) checkShape(spec.resume, { pending: "value", effects: "array" }, "Resume");
  if (spec.reset !== undefined) checkShape(spec.reset, { requested: "value", effects: "array" }, "Reset");
  if (spec.available !== undefined) checkShape(spec.available, { exhausted: "value", effects: "array" }, "Availability");
  for (const key of ["requested", "active", "idle"] as const) checkTest(spec[key], "Lifecycle " + key);
  for (const guard of spec.canActivate ?? []) checkTest(guard, "Lifecycle canActivate");
  if (spec.resume) checkTest(spec.resume.pending, "Resume pending");
  if (spec.reset) checkTest(spec.reset.requested, "Reset requested");
  if (spec.available) checkTest(spec.available.exhausted, "Availability exhausted");
  const { reset,available,resume,active,requested,activate,deactivate } = spec;
  const guards = [spec.idle,...(spec.canActivate ?? [])];
  const enter = guards.reduceRight<Effects>((body,test) => [when(test,body)],activate);
  const transition = cases([[requested,enter],[active,deactivate]]);
  const change = [transition];
  return [
    ...(reset ? [when(reset.requested,reset.effects)] : []),
    ...(available ? [when(available.exhausted,[...available.effects,stop])] : []),
    resume ? cases([[resume.pending,resume.effects],[absent(loading),change]]) : when(absent(loading),change),
  ];
}

export const spend = (used: Field<number>,remaining: Field<number>,cost: Numeric = 1) =>
  [increase(used,cost),decrease(remaining,cost)];
