import { key, type CatalogRecord } from "./records";
import type { Portal } from "./document";
import type { BonusItem } from "./item-effects";
import { abilityField, intSkills, skillField, value } from "./item-names";
import { ordinals, slots } from "./item-procedures";

export type PurchaseForm = {
  id: string; title: string; template: string; panel: string;
  defaultSlot: string; excludedSlots: readonly string[];
};

const at = (id: string) => `portal[${id}]`;
function caption(id: string, text: string): Portal {
  return ["portal", { id, style: "lblNormal", showinvalid: "yes" }, ["label", { text: "Select "+text+":" }]];
}

type Row = { control: string; label: string; width: number };
function row(target: "ability" | "skill" | "ranks", portals: Portal[]): Row[] {
  const ability = target === "ability";
  return slots.map(i => {
    const suffix = i === 1 ? "" : i;
    const prefix = target === "ranks" ? "intSkill" : "skill";
    const control = ability ? "chAbility"+suffix : prefix+i;
    const label = ability ? "chAbi"+suffix+"Nam" : prefix+"Nam"+i;
    portals.push(caption(label, ordinals[i-1]+(ability ? " ability" : " skill")),
      ["portal", { id: control, style: "menuNormal" }, ["menu_things", {
        field: (ability ? "usrChosen" : "gInnaSkl")+i, component: ability ? "BaseAttr" : "BaseSkill",
        ...(ability && i === 1 && { defthing: "aDEX" }), maxvisible: 6, usepicks: "hero",
      }]]);
    return { control, label, width: ability ? 115 : 110 };
  });
}

function positions(rows: Row[], ranks: Row[], ability: boolean) {
  const lines: string[] = [];
  function place(items: Row[], top: string, left: string, equalWidth: boolean) {
    const first = at(items[0]!.control);
    items.forEach(({ control, label, width },i) => {
      const p = at(control), l = at(label);
      if (!i) lines.push(`${p}.width = ${width}`, `${p}.top = ${top}`, `${p}.left = ${left}`);
      else {
        const previous = at(items[i-1]!.control);
        const y = `${p}.top = ${equalWidth ? first : previous}.top`;
        const size = `${p}.width = ${equalWidth ? first+".width" : width}`;
        lines.push(...(equalWidth ? [y, size] : [size, y]), `${p}.left = ${previous}.right + 20`);
      }
      lines.push(`${l}.top = ${p}.top - 20`, `${l}.left = ${p}.left`);
    });
  }
  place(rows, "50", "20", ability);
  const first = at(rows[0]!.control);
  place([{ control: "chSlot", label: "chSlotNam", width: 110 }], first+".top + 50", first+".left", false);
  lines.push(`portal[chBonus].width = ${ability ? 40 : 60}
portal[chBonus].top = portal[chSlot].top
portal[chBonus].left = portal[chSlot].right + 60
portal[chBonusNam].top = portal[chBonus].top - 20
portal[chBonusNam].left = portal[chBonus].left - 20`);
  if (ranks.length) place(ranks, "portal[chSlot].top + 50", "portal[chSlot].left", false);
  const last = at(ranks[0]?.control ?? "chSlot");
  lines.push(`portal[offslotWarn].top = ${last}.top + 30
portal[offslotWarn].left = ${last}.left
portal[name].top = portal[offslotWarn].top + 25
portal[name].left = portal[offslotWarn].left`);
  const hide = (test: string, ...ids: string[]) =>
    lines.push(`if (${test}) then\n${ids.map(id => "  "+at(id)+".visible = 0").join("\n")}\nendif`);
  hide("field[abValue].value = 0", "offslotWarn");
  rows.slice(1).forEach(({control},i) => hide((ability ? abilityField : skillField)(i+1)+".ischosen = 0", control));
  if (ranks.length) {
    hide(intSkills+" = 0", ...ranks.map(r => r.control));
    for (let i = ranks.length; i > 0; i--) hide(value+" < "+(2*i), ranks[i-1]!.control);
  }
  return lines.join("\n");
}

export function purchaseForm(form: PurchaseForm, spec: BonusItem, warning: string): NonNullable<CatalogRecord["editor"]> {
  const id = key(form.id), entity = key("g"+id), panel = key("p"+id), layout = key("l"+id);
  const ability = spec.target === "ability";
  const portals: Portal[] = [];
  function slot() {
    const filter = form.excludedSlots.map(id => "!thingid."+key(id)).join(" & ");
    const menu = {
      field: "usrChosen4", component: "ItemSlot", defthing: key(form.defaultSlot), maxvisible: 6, usepicks: "hero",
    };
    portals.push(caption("chSlotNam","item slot"),
      ["portal", { id: "chSlot", style: "menuNormal" },
        filter ? ["menu_things", menu, ["candidate", {}, filter]] : ["menu_things", menu]]);
  }
  if (ability) slot();
  const rows = row(spec.target, portals);
  if (!ability) slot();
  portals.push(["portal", { id: "chBonusNam", style: "lblNormal" }, ["label", { text: "Select bonus:" }]],
    ability ? ["portal", { id: "chBonus", style: "menuNormal" },
      ["menu_literal", { field: "usrIndex", maxvisible: 6 },
        ...spec.choices.map(n => ["choice", { display: "+"+n, value: n }] as const)]]
    : ["portal", { id: "chBonus", style: "incrSimple" }, ["incrementer", { field: "usrIndex" }]]);
  const ranks = ability ? row("ranks", portals) : [];
  portals.push(
    ["portal", { id: "name", style: "lblNormal" }, ["label", {}, ["labeltext", {}, '@text = "Item name: " & field[livename].text']]],
    ["portal", { id: "offslotWarn", style: "lblWarning" }, ["label", {}, ["labeltext", {}, "call "+key(warning)]]]);
  return {
    entity: ["entity", { id: entity, form: panel, thingbuytemplate: "BuyGeneral" }, ["bootstrap", { thing: "gCustMagic" }]],
    controls: [
      ["portal", { id, style: "lblTitle" }, ["label", { text: form.title, istitle: "yes" }]],
      ["template", { id, name: form.template, compset: "Wondrous" }, ...portals,
        ["position", {}, positions(rows, ranks, ability)]],
      ["layout", { id: layout }, ["portalref", { portal: id }], ["templateref", { template: id, dynamic: "yes" }],
        ["position", {}, `portal[${id}].width = 430\nwidth = 430\nheight = ${ability ? 220 : 170}`]],
      ["panel", { id: panel, name: form.panel, entity }, ["layoutref", { layout }],
        ["position", {}, `perform layout[${layout}].render\nwidth = layout[${layout}].width\nheight = layout[${layout}].height`]],
    ],
  };
}
