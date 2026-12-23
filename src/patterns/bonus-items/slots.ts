import { occupies, program as p, type BodySlot } from "type20/pf1";

export type Affinities = {
  preferred: Record<string, readonly BodySlot[]>;
  universalSlots?: readonly BodySlot[];
  unrestricted?: readonly string[];
};
export type Slot = { slot: BodySlot; noun: string; weight?: number };
export type ItemProcedures = { warning: string; name: string; weight: string };
export const ordinal = (index: number) => index+["st","nd","rd"][index-1]!;

export function slotCheck(id: string,group: string,affinity: Affinities,slots: readonly Slot[]) {
  const available = new Set(slots.map(s => s.slot));
  function worn(slot: BodySlot) {
    if (!available.has(slot)) throw Error("Undefined item slot: "+slot);
    return occupies(slot);
  }
  return p.procedure(id,{ offslot: "number" },({ offslot },pick) => {
    const target = (id: string) => p.tagValue(pick,group,id);
    const exempt = [...(affinity.universalSlots ?? []).map(worn),...(affinity.unrestricted ?? []).map(target)];
    const rows = Object.entries(affinity.preferred);
    if (!rows.length) throw Error("Expected slot affinities");
    return [
      p.set(offslot,0),...(exempt.length ? [p.stopIf(p.present(p.sum(...exempt)))] : []),
      p.cases(rows.map(([id,allowed]) => {
        if (!allowed.length) throw Error("Missing allowed slot for "+id);
        return [p.present(target(id)),[p.when(p.absent(p.sum(...allowed.map(worn))),[p.set(offslot,1)])]];
      })),
    ];
  });
}

export function itemProcedures(ids: ItemProcedures,items: readonly Slot[],count: number,
  warning: (positions: string,plural: boolean) => string = (positions,plural) =>
    "Warning: "+positions+(plural ? " selections are" : " selection is")+" offslot (cost increased)") {
  const ring = [
    p.removeTag(p.self,"SpecialTab","GRWondrous"),p.removeTag(p.self,"gType","Wonder"),
    p.assignTag(p.self,"SpecialTab","GRRing"),p.assignTag(p.self,"gType","Ring"),
  ];
  const weights = items.flatMap(({ slot,weight }): p.Branch[] =>
    weight === undefined ? [] : [[p.present(occupies(slot)),[p.set(p.state.weight,weight)]]]);
  const masks = Array.from({ length: 2**count-1 },(_,i) => 2**count-1-i);
  return {
    warning: p.procedure(ids.warning,{},() => [
      p.cases(masks.map(mask => {
        const affected = Array.from({ length: count },(_,i) => i+1).filter(i => mask & (1 << (i-1)));
        const names = affected.length === count && count > 1 ? "all" : affected.map(ordinal).join(" and ");
        return [p.eq(p.state.value(),mask),[p.set(p.labelText,warning(names,affected.length > 1))]];
      })),
    ],"label"),
    name: p.procedure(ids.name,{},() => [
      p.declare(p.local("slot","string")),p.set(p.state.name,"Item of "),
      p.cases(items.map(({ slot,noun }) => [p.present(occupies(slot)),[
        p.set(p.state.name,noun+" of "),...(slot === "ring" ? ring : []),
      ]]),[],true),
    ]),
    weight: p.procedure(ids.weight,{},() => [weights.length ? p.cases(weights,[],true) : p.stop]),
  };
}
