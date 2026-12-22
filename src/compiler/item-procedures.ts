import { key } from "./records";
import { literal } from "./plan";

export type ItemSlot = { tag: string; noun: string; weight?: number; ring?: boolean };
export type Affinity = {
  group: string; rules: Record<string, readonly string[]>;
  anySlot?: readonly string[]; anyTarget?: readonly string[];
};
export type ItemProcedures = {
  warning: string; name: string; weight: string;
};

export const ordinals = ["1st", "2nd", "3rd"] as const;
export const slots = [1,2,3] as const;
const equipped = (id: string) => `tagis[Hero.${key(id)}]`;

export function slotCheck(id: string, affinity: Affinity) {
  const focus = (id: string) => `focus.tagis[${key(affinity.group)}.${key(id)}]`;
  const exempt = [...(affinity.anyTarget ?? []).map(equipped), ...(affinity.anySlot ?? []).map(focus)];
  const rows = Object.entries(affinity.rules);
  if (!rows.length) throw Error("Expected slot affinities");
  const code = [
    "var offslot as number", "offslot = 0",
    ...(exempt.length ? [`doneif (${exempt.join(" + ")} <> 0)`] : []),
    ...rows.map(([target, allowed],i) => {
      if (!allowed.length) throw Error("Missing allowed slot for " + target);
      return `${i ? "elseif" : "if"} (${focus(target)} <> 0) then
  if (${allowed.map(equipped).join(" + ")} = 0) then
    offslot = 1
  endif`;
    }),
    "endif",
  ].join("\n");
  return ["procedure", { id: key(id), context: "pick" }, code] as const;
}

function warnings() {
  return [7,6,5,4,3,2,1].map((mask,i) => {
    const affected = ordinals.filter((_,bit) => mask & (1 << bit));
    const names = mask === 7 ? "all" : affected.join(" and ");
    const subject = affected.length === 1 ? "ability is" : "abilities are";
    return `${i ? "elseif" : "if"} (field[abValue].value = ${mask}) then
  @text = "Warning: ${names} ${subject} offslot (cost increased)"`;
  }).join("\n") + "\nendif";
}

export function itemProcedures(ids: ItemProcedures, items: readonly ItemSlot[]) {
  if (!items.length || new Set(items.map(s => s.tag)).size !== items.length) throw Error("Expected distinct item slots");
  const ring = `perform delete[SpecialTab.GRWondrous]
perform delete[gType.Wonder]
perform assign[SpecialTab.GRRing]
perform assign[gType.Ring]`;
  const branch = (item: ItemSlot, i: number) => `${i ? "elseif" : "if "}(${equipped(item.tag)} <> 0) then`;
  const names = items.map((item,i) => `${branch(item,i)}
  field[livename].text = "${literal(item.noun)} of "${item.ring ? "\n  "+ring.replaceAll("\n","\n  ") : ""}`);
  const weights = items.filter(item => item.weight !== undefined).map((item,i) =>
    `${branch(item,i)}\n  field[gWeight].value = ${item.weight}`);
  return {
    warning: ["procedure", { id: key(ids.warning), scripttype: "label" }, warnings()] as const,
    name: ["procedure", { id: key(ids.name), context: "pick" },
      ['var slot as string', 'field[livename].text = "Item of "', ...names, "endif"].join("\n")] as const,
    weight: ["procedure", { id: key(ids.weight), context: "pick" },
      weights.length ? [...weights, "endif"].join("\n") : "done"] as const,
  };
}
