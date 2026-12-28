import { grantStages } from "./timing";
import { checkShape, describeInput, ruleLabel } from "../compiler/identity";
import { quantity, nonnegative, type Identity, recordHeader } from "./validation";
import { type Action as EffectAction, type Host } from "../adjustment";
import { handle, type Action, type Label, type Host as HostData } from "../adjustment/nodes";
import { on, assignTag, hero, when } from "../program";
import { cases, forEachPickWhere, stopIf, type Effects } from "../compiler/effects";
import { absent, each, heroTagged, numberField, parent, present, tagValue } from "./expressions";
import { tag, type CatalogRecord } from "../compiler/records";
import { components } from "./components";
import { effectShape, recordEffects, type RecordOptions } from "./record-effects";

type Property<K extends string> = Identity<"itemProperty"> & RecordOptions<"equipment", (item: Host<K>) => readonly EffectAction[]> & {
  price: { bonus: number; gold?: never } | { gold: number; bonus?: never }; casterLevel?: number;
};

function mentions(value: unknown, host: HostData): boolean {
  if (value === host) return true;
  return typeof value === "object" && value !== null && Object.values(value).some(v => mentions(v, host));
}
function changes(action: Action): readonly Action[] {
  return "effects" in action ? action.effects.flatMap(changes) : [action];
}

function propertyText(action: Action): action is Extract<Action, { kind: "title" | "appendDescription" }> & { target?: never } {
  return action.kind === "title" || (action.kind === "appendDescription" && !action.target);
}

// A property's own text can name its carrier directly. Weapon statistics
// and tags belong to each weapon receiving the property.
function readsRecipient(label: Label, host: HostData): boolean {
  if (typeof label === "string" || label.kind === "name") return false;
  if (label.kind === "join") return label.parts.some(part => readsRecipient(part, host));
  return mentions(label, host);
}

function needsRecipient(action: Action, host: HostData): boolean {
  if ("effects" in action)
    return (action.kind === "when" && mentions(action.test, host)) ||
      action.effects.some(child => needsRecipient(child, host));
  if (propertyText(action)) return readsRecipient(action.label, host);
  return mentions(action, host);
}

function property<K extends string>(spec: Property<K>, type: K, powerType: string, guards: Effects,
  spread?: (direct: Effects, passedOn: Effects) => Effects): CatalogRecord<"ItemPower"> {
  const header = recordHeader("ItemPower", spec, { ...effectShape, effects: "function?", price: "value", casterLevel: "value?" });
  const host = { kind: "host", type } as const;
  const { effects: build, price, ...record } = spec;
  const label = ruleLabel(spec.id, spec.name);
  if (!price || typeof price !== "object") throw Error(label + " — Expected a property price");
  if (("bonus" in price && "gold" in price) || !Object.keys(price).length)
    throw Error(label + " — Specify exactly one price in bonus or gold, received " + describeInput(price));
  if (price.bonus !== undefined) {
    checkShape<{ bonus: number }>(price, { bonus: "value" }, label + " price");
    quantity(price.bonus, "price bonus", spec, 1);
  } else {
    checkShape<{ gold: number }>(price, { gold: "value" }, label + " price");
    nonnegative(price.gold, "gold price", spec);
  }
  const effects = build ? build(handle(host)) : [];
  if (!Array.isArray(effects)) throw Error(label + " — Expected an array from effects, received " + describeInput(effects));
  if (!effects.length && !spec.grants?.length && !spec.uses) throw Error(label + " — Property without effects: " + spec.name + ", effects received []");
  const equipped = present(numberField("gIsEquip", parent));
  const compiled = recordEffects({ ...record, effects }, { guards, host: { ref: host, target: parent },
    ...(spread && { spread: (action: Action) => {
      const writes = changes(action);
      if (!needsRecipient(action, host)) {
        // Weapon stats and labels must work in inventory. Only benefits
        // to the wearer depend on whether this carrier is equipped.
        if (writes.every(propertyText)) return;
        return { combine: (direct: Effects) => [when(equipped, direct)] };
      }
      // Forward only writes to the weapon. A condition or amount that
      // reads it must never turn one hero effect into a per-weapon effect.
      const text = writes.find(propertyText);
      if (text) {
        const field = text.kind === "title" ? "title" : "description";
        throw Error("The property " + field + " is shared by all recipient weapons. " +
          "Separate the " + field + " from weapon effects and conditions. " +
          "Use nameOf(weapon) for the carrier or annotate(weapon, ...) for individual weapons.");
      }
      for (const change of writes) {
        const target = "stat" in change ? change.stat.target : "target" in change ? change.target : undefined;
        if (target !== host) throw Error("Separate hero effects from item effects: " + spec.name);
      }
      return { target: each, combine: spread };
    } }) });
  // A power lives inside an item's gizmo. Bootstrap its grants on the hero
  // once if any parent is equipped, after gIsEquip is calculated at First/495.
  let companion: CatalogRecord | undefined;
  if (compiled.grants.length) {
    const id = "tP" + Bun.SHA256.hash(spec.id, "hex").slice(0, 8);
    compiled.tags.push(tag("Custom", id));
    compiled.programs.unshift(on("propertyGrants", [
      when(equipped, [assignTag(hero, "Custom", id)]),
    ]));
    const condition = { stage: grantStages.conditional, test: heroTagged("Custom", id) };
    companion = {
      identity: { id, name: spec.name + " grants" }, component: "Mechanics",
      grants: compiled.grants.map(grant => ({ ...grant, condition })),
    };
  }
  return {
    ...header, analysis: compiled.analysis,
    fields: { ...("bonus" in price ? { iPrice: price.bonus } : { iPriceCash: price.gold }), iCL: spec.casterLevel, ...compiled.fields },
    tags: [tag("PowerType", powerType), ...(spec.toggle !== undefined ? [tag("Helper", "Shadow")] : []), ...compiled.tags],
    programs: compiled.programs, ...(companion && { companion }),
  };
}

const weapons = components.weapons.component;
// A property can sit on a weapon or on an item that passes it on to other weapons.
export const weaponProperty = (spec: Property<"weapon">) => property(spec, "weapon", "Weapon", [], (direct, passedOn) => [
  cases([[present(tagValue(parent, "component", weapons)), direct]],
    [forEachPickWhere(weapons, "container.child[gCustMagic].field[gWeapExpr].text", passedOn)]),
]);
export const armorProperty = (spec: Property<"armor">) =>
  property(spec, "armor", "Armor", [stopIf(absent(numberField("gIsEquip", parent)))]);
