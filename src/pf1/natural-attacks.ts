import {
  inGizmo, join, maximum, nameOf, numberText, tagNames, view, where,
  type Collection, type Feature, type Minion, type PickRef, type PolyForm,
} from "../adjustment";
import { tagMax } from "../adjustment/read";
import type { NaturalAttack } from "./creature";
import { lookup, quantity } from "./validation";
import { components } from "./components";

const dice: Record<NaturalAttack["damage"], string> = {
  "1": "1_1", "1d2": "1d2_2", "1d3": "1d3_3", "1d4": "1d4_4", "1d6": "1d6_5", "1d8": "1d8_6",
  "1d10": "1d10_304", "1d12": "1d12_404", "2d4": "2d4_6", "2d6": "2d6_104", "2d8": "2d8_204",
  "2d10": "2d10_504", "3d6": "3d6_8", "3d8": "3d8_306", "4d6": "4d6_106", "4d8": "4d8_206", "6d6": "6d6_107",
};
// Native attacks use a fixed tag vocabulary. Thrown weapons instead
// store text and also accept a single die written as d6.
export function weaponDamage(value: string) {
  if (typeof value !== "string" || !/^(?:[1-9]\d*|(?:[1-9]\d*)?d[1-9]\d*)$/.test(value))
    throw Error("Expected weapon damage such as d6 or 2d4");
  return value;
}

export function naturalDamage(value: NaturalAttack["damage"]) {
  lookup(dice, value, "natural attack damage");
  return value;
}

export function attackCount(count: number) {
  return quantity(count, "natural attack count", undefined, 1);
}

export const attacks: Record<NaturalAttack["kind"], string> = {
  bite: "wBite", claws: "wClaw", gore: "wGore", slam: "wSlam", "tail slap": "wTailSlap", hooves: "wHooves",
  talons: "wTalon", wings: "wWing", tentacles: "wTentacle", sting: "wSting", kick: "wKick", pincers: "wPincer",
  constrict: "wConstrict", rake: "wRake", trample: "wTrample", rend: "wRend", spikes: "wManSpike",
};

export function grantNaturalAttack(attack: NaturalAttack, customGroup?: string): Feature<"weapon">[] {
  const grants: Feature<"weapon">[] = [];
  const count = attackCount(attack.count ?? 1);
  const damage = lookup(dice, attack.damage, "natural attack damage");
  // On a two-handed race Classic caps each claw pick at two attacks.
  const group = attack.kind === "claws" ? 2 : count;
  for (let remaining = count; remaining > 0; remaining -= group) {
    grants.push({ kind: "grant", recordType: "weapon", id: lookup(attacks, attack.kind, "natural attack"),
      properties: { Value: String(Math.min(group, remaining)), wMain: damage,
        ...(customGroup ? { Custom: customGroup } : {}) } });
  }
  return grants;
}

const weapons = { ...components.naturalWeapons, menu: "YourWep" };

function readAttack(weapon: PickRef<"weapon">) {
  const name = nameOf(weapon);
  // A single attack (e.g. a bite) usually has no multiplicity tag.
  const count = maximum(1, tagMax(weapon, "Value"));
  const damageDice = tagNames(weapon, "wMain");
  return {
    weapon, name, count, damageDice,
    summary: join(name, " x", numberText(count), " (", damageDice, ")"),
  } as const;
}

export function naturalAttacksFor(minion?: Minion) {
  return attackView(minion ? { ...weapons, minion } : weapons);
}

export function formAttacks(polyForm: PolyForm) {
  // The gizmo can also contain disabled attacks such as a tier I leopard's rake.
  return attackView(where(inGizmo(polyForm.gizmo, components.naturalWeapons),
    { type: "weapon", group: "Helper", tag: "AllwFormAb" }));
}

function attackView(source: Collection<"weapon">) {
  return {
    ...view(source, readAttack),
    ofKind(kind: NaturalAttack["kind"]) {
      return view(where(source, { type: "weapon", group: "thingid", tag: lookup(attacks, kind, "natural attack") }), readAttack);
    },
  };
}

export const naturalAttacks = naturalAttacksFor();
