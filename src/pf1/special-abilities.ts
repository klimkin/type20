import { referenceId, recordHeader, type Identity, lookup } from "./validation";
import type { Amount } from "../adjustment";
import { stopIf } from "../compiler/effects";
import { absent, linked, lt, numberField, root, self, sum, tagNumber, tagValue } from "./expressions";
import { tag, type RecordRef, type CatalogRecord } from "../compiler/records";
import { recordEffects, type RecordOptions } from "./record-effects";
import { disabled } from "./traits";

const types = { extraordinary: "Extra", supernatural: "Super", spellLike: "SpellLike" };
const kinds = {
  attack: "Attack", defense: "Defense", weakness: "Weakness", aura: "Aura", skill: "Skill",
  sense: "Sense", immunity: "Immune", movement: "Movement",
};
const saves = {
  strength: "aSTR", dexterity: "aDEX", constitution: "aCON", intelligence: "aINT", wisdom: "aWIS", charisma: "aCHA",
};
const shown = { plain: "AppValue", signed: "SignAppVal" };
type SpecialAbility<K extends string, D extends "record" | "progression" = "record"> = Identity<K> & RecordOptions<D> & {
  dc?: keyof typeof saves; value?: Amount; showValue?: keyof typeof shown;
  type?: keyof typeof types; kind?: keyof typeof kinds | readonly (keyof typeof kinds)[];
};
type Options = Parameters<typeof recordEffects>[1];

// The effective level in the class that gave the current class ability.
export const sourceClassLevel: Amount = { kind: "sourceLevel" };

function specialAbility(
  component: "RaceSpec" | "CustomSpec" | "ClSpecial",
  spec: SpecialAbility<"ability" | "classAbility">, options: Options, marks: CatalogRecord["tags"] = [],
): CatalogRecord {
  const { fields, tags, programs, grants, analysis } = recordEffects(spec, options);
  const { dc, value, showValue } = spec;
  if (showValue && value === undefined) throw Error("No value to show: " + spec.name);
  return {
    ...recordHeader(component, spec), programs, fields, grants, analysis,
    tags: [
      ...(spec.type !== undefined ? [tag("AbilType", lookup(types, spec.type, "ability type", spec))] : []),
      ...[spec.kind ?? []].flat().map(kind => tag("SpecType", lookup(kinds, kind, "ability kind", spec))), ...marks, ...tags,
      ...(dc !== undefined ? [tag("StandardDC", lookup(saves, dc, "DC ability", spec))] : []),
      ...(showValue !== undefined ? [tag("LvNameApp", lookup(shown, showValue, "display format", spec))] : []),
    ],
  };
}

export const racialAbility = (spec: SpecialAbility<"ability">) =>
  specialAbility("RaceSpec", spec, { guards: [disabled] }, [tag("Helper", "ShowSpec")]);

type ClassAbility =
  | (SpecialAbility<"classAbility", "progression"> & { optionFor?: never })
  | (SpecialAbility<"classAbility"> & { optionFor: readonly RecordRef<"class" | "archetype">[] });

// Hero Lab sets ShowSpec after it counts levels, so earlier phases compare the level themselves.
const beforeLevels = new Set(["First", "PreLevel"]);
export function classAbility({ optionFor, ...spec }: ClassAbility): CatalogRecord {
  if (optionFor && !optionFor.length) throw Error("Expected a class menu: " + spec.name);
  const source = linked(root, optionFor ? "table" : "varies");
  const sourceLevel = sum(numberField("cTotalLev", source), numberField("xExtraLev"), numberField("xEffectLev"));
  const reached = (phase: string) => stopIf(beforeLevels.has(phase)
    ? lt(sourceLevel, tagNumber(self, "ClSpecWhen")) : absent(tagValue(self, "Helper", "ShowSpec")));
  return specialAbility(optionFor ? "CustomSpec" : "ClSpecial", spec,
    { sourceLevel, grantSource: optionFor ? "record" : "progression",
      guards: phase => [disabled, ...(optionFor ? [] : [reached(phase)])] },
    (optionFor ?? []).map(menu => tag("SpecSource", referenceId(menu, "class", "archetype"))));
}
