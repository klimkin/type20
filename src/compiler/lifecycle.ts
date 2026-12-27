import { checkOptions } from "./identity";
import { absent, loading, present, type Field, type Numeric, type Test } from "./expressions";
import { cases, decrease, increase, stop, stopIf, when, type Effects } from "./effects";

export function initializeOrReset(spec: {
  fresh: Test; restore?: Effects; initialize: Effects; reset?: { skipWhen: Test; validate?: Effects };
}) {
  checkOptions(spec, ["fresh", "restore", "initialize", "reset"], "Initialization");
  if (spec.reset !== undefined) checkOptions(spec.reset, ["skipWhen", "validate"], "Reset");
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
  checkOptions(spec, ["requested", "active", "idle", "activate", "deactivate", "resume", "reset", "available", "canActivate"], "Lifecycle");
  if (spec.resume !== undefined) checkOptions(spec.resume, ["pending", "effects"], "Resume");
  if (spec.reset !== undefined) checkOptions(spec.reset, ["requested", "effects"], "Reset");
  if (spec.available !== undefined) checkOptions(spec.available, ["exhausted", "effects"], "Availability");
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
