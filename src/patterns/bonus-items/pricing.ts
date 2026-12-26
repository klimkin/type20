import { program as p } from "type20/core";
import type { slotCheck } from "./slots";

export type ItemPricing = {
  pricing: { base: number; extra: number; offSlot: number; formula?: (value: p.Numeric,base: number) => p.Numeric };
  caster: { multiplier: number; divisor?: number; extra: number };
};

export const squarePrice = (value: p.Numeric,base: number) => p.multiply(value,value,base);
export function price({ pricing,caster }: ItemPricing,fields: p.Selection[],check: ReturnType<typeof slotCheck>) {
  const { index: value,cost,casterLevel } = p.state;
  const warning = p.state.value();
  if ([pricing.base,pricing.extra,pricing.offSlot].some(n => !Number.isFinite(n) || n < 0)) throw Error("Invalid item pricing");
  if ([caster.multiplier, caster.extra].some(n => !Number.isFinite(n) || n < 0) ||
      (caster.divisor !== undefined && (!Number.isFinite(caster.divisor) || caster.divisor <= 0)))
    throw Error("Invalid caster level formula");
  const base = p.local("bc");
  return [
    p.set(casterLevel,p.multiply(caster.divisor ? p.divide(value,caster.divisor) : value,caster.multiplier)),
    p.declare(base),p.set(base,(pricing.formula ?? squarePrice)(value,pricing.base)),p.set(cost,base),check.bind,
    ...fields.map((field,i) => p.when(p.present(field.selected),[
      ...(i ? [p.increase(cost,p.multiply(base,pricing.extra)),p.increase(casterLevel,caster.extra)] : []),
      check.invoke({},field.chosen),
      p.when(p.present(check.parameters.offslot),[
        p.increase(cost,p.multiply(base,pricing.offSlot)),i ? p.increase(warning,2**i) : p.set(warning,1),
      ]),
    ])),
  ];
}
