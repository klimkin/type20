import {
  absent, assignTag, cases, declare, eq, labelText, local, present, procedure, removeTag, self, set, state,
  stop, stopIf, sum, tagValue, when, type Branch,
} from "../program";
import { bodySlots, type BodySlot } from "./catalog";

export type Affinities = {
  preferred: Record<string, readonly BodySlot[]>;
  universalSlots?: readonly BodySlot[];
  unrestricted?: readonly string[];
};
export type Slot = { slot: BodySlot; noun: string; weight?: number };
export type ItemProcedures = { warning: string; name: string; weight: string };
export const ordinal = (index: number) => index+["st","nd","rd"][index-1]!;
const equipped = (slot: BodySlot) => tagValue(self,"Hero",bodySlots[slot]);

export function slotCheck(id: string,group: string,affinity: Affinities,slots: readonly Slot[]) {
  const available = new Set(slots.map(s => s.slot));
  function worn(slot: BodySlot) {
    if (!available.has(slot)) throw Error("Undefined item slot: "+slot);
    return equipped(slot);
  }
  return procedure(id,{ offslot: "number" },({ offslot },pick) => {
    const target = (id: string) => tagValue(pick,group,id);
    const exempt = [...(affinity.universalSlots ?? []).map(worn),...(affinity.unrestricted ?? []).map(target)];
    const rows = Object.entries(affinity.preferred);
    if (!rows.length) throw Error("Expected slot affinities");
    return [
      set(offslot,0),...(exempt.length ? [stopIf(present(sum(...exempt)))] : []),
      cases(rows.map(([id,allowed]) => {
        if (!allowed.length) throw Error("Missing allowed slot for "+id);
        return [present(target(id)),[when(absent(sum(...allowed.map(worn))),[set(offslot,1)])]];
      })),
    ];
  });
}

export function itemProcedures(ids: ItemProcedures,items: readonly Slot[],count: number,
  warning: (positions: string,plural: boolean) => string = (positions,plural) =>
    "Warning: "+positions+(plural ? " selections are" : " selection is")+" offslot (cost increased)") {
  if (!items.length || new Set(items.map(s => s.slot)).size !== items.length) throw Error("Expected distinct item slots");
  const ring = [
    removeTag(self,"SpecialTab","GRWondrous"),removeTag(self,"gType","Wonder"),
    assignTag(self,"SpecialTab","GRRing"),assignTag(self,"gType","Ring"),
  ];
  const weights = items.flatMap(({ slot,weight }): Branch[] =>
    weight === undefined ? [] : [[present(equipped(slot)),[set(state.weight,weight)]]]);
  const masks = Array.from({ length: 2**count-1 },(_,i) => 2**count-1-i);
  return {
    warning: procedure(ids.warning,{},() => [
      cases(masks.map(mask => {
        const affected = Array.from({ length: count },(_,i) => i+1).filter(i => mask & (1 << (i-1)));
        const names = affected.length === count && count > 1 ? "all" : affected.map(ordinal).join(" and ");
        return [eq(state.value(),mask),[set(labelText,warning(names,affected.length > 1))]];
      })),
    ],"label"),
    name: procedure(ids.name,{},() => [
      declare(local("slot","string")),set(state.name,"Item of "),
      cases(items.map(({ slot,noun }) => [present(equipped(slot)),[
        set(state.name,noun+" of "),...(slot === "ring" ? ring : []),
      ]]),[],true),
    ]),
    weight: procedure(ids.weight,{},() => [weights.length ? cases(weights,[],true) : stop]),
  };
}
