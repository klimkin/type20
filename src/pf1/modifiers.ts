import { describeInput } from "../compiler/identity";
import type { Check, Modifier, Outcome } from "../dsl";
import { child, multiply, numberField, type Numeric, type Target } from "./expressions";
import { decrease, increase } from "../compiler/effects";
import { modify } from "./macros";

export function checkMagnitude(amount: number) {
  if (!Number.isSafeInteger(amount) || !amount) throw RangeError("Expected a signed check modifier amount, received " + describeInput(amount));
}

// These two modifier types have separate nonstacking penalty fields.
export const signedFields = {
  luck: { label: "Luck", bonus: "BonLuck", penalty: "PenLuck" },
  morale: { label: "Morale", bonus: "BonMorale", penalty: "PenMorale" },
} as const;

export function signedField(type: string) {
  return Object.hasOwn(signedFields, type) ? signedFields[type as keyof typeof signedFields] : undefined;
}

export function applyModifier(target: Target, mod: Modifier, stacks: Numeric) {
  if (mod.operation === "maximum") return modify("bonus", mod.field, target, mod.delta, true);
  const change = mod.delta < 0 ? decrease : increase;
  return change(numberField(mod.field, target), multiply(stacks, Math.abs(mod.delta)));
}

export function applyOutcome(check: Pick<Check, "picks" | "apply">, mod: Outcome, stacks: Numeric) {
  if (mod.operation === "program") return mod.run(stacks);
  if (check.apply) return check.apply(mod, stacks);
  return check.picks.map(id => applyModifier(child(id), mod, stacks));
}
