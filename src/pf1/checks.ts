import { modifier, effectTarget, type Check, type Modifier } from "../dsl";
import { child,each,multiply,numberField,type Numeric,type Target,type Filter } from "../compiler/expressions";
import { decrease,forEachPick,increase } from "../compiler/effects";
import { modify } from "./macros";
import type { Collection } from "../adjustment";

function applyModifier(target: Target,mod: Modifier,stacks: Numeric) {
  if (mod.operation === "maximum") return modify("bonus",mod.field,target,mod.delta,true);
  return (mod.delta < 0 ? decrease : increase)(numberField(mod.field,target),multiply(stacks,Math.abs(mod.delta)));
}

export function collectionCheck(key: string,label: string,source: Collection,filter?: Filter) {
  return effectTarget(key,label,(mod,stacks) => [forEachPick(source,[applyModifier(each,mod,stacks)],filter)]);
}

export function checkGroup(key: string,label: string,...members: Check[]): Check {
  const picks = [...new Set(members.filter(m => !m.apply).flatMap(m => m.picks))];
  const handlers = [...new Set(members.flatMap(m => m.apply ? [m.apply] : []))];
  if (!handlers.length) return { key,label,picks };
  return effectTarget(key,label,(mod,stacks) => [
    ...picks.map(id => applyModifier(child(id),mod,stacks)),...handlers.flatMap(run => run(mod,stacks)),
  ]);
}

const d20Checks = {
  attack: { key: "A", label: "Attack", picks: ["Attack"] },
  reflex: { key: "R", label: "Reflex", picks: ["svRef"] },
  fortitude: { key: "F", label: "Fortitude", picks: ["svFort"] },
  skills: { key: "S", label: "Skills", picks: ["AllSkills"] },
  will: { key: "W", label: "Will", picks: ["svWill"] },
  initiative: { key: "I", label: "Initiative", picks: ["Initiative"] },
} as const satisfies Record<string, Check>;

export const checks = {
  ...d20Checks,
  anyD20: checkGroup("D","Any d20",...Object.values(d20Checks)),
} as const satisfies Record<string, Check>;

// Keep the one-character keys stable for saved characters.
function code(keys: string, n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw RangeError("Expected a positive magnitude");
  return keys.charAt(n - 1) || keys+"-"+n;
}

export function luck(n: number) {
  return modifier({
    key: code("123456789", n),
    field: "BonLuck",
    operation: "maximum",
    delta: n,
    label: `+${n} luck`,
  });
}

export function penalty(n: number) {
  return modifier({
    key: code("-BCDEFGHI", n),
    field: "Penalty",
    operation: "add",
    delta: -n,
    label: `-${n}`,
  });
}

export function morale(n: number) {
  return modifier({
    key: code("LMNOPQRST", n),
    field: "BonMorale",
    operation: "maximum",
    delta: n,
    label: `+${n} morale`,
  });
}
