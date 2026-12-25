import type { Amount } from "../adjustment";
import { stopIf } from "../compiler/effects";
import { absent, linked, lt, numberField, root, self, sum, tagNumber, tagValue } from "./expressions";
import { recordId, tag, type RecordRef, type CatalogRecord, type Identity } from "../compiler/records";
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
type SpecialAbility = Identity & RecordOptions & {
  dc?: keyof typeof saves; value?: Amount; showValue?: keyof typeof shown;
  type?: keyof typeof types; kind?: keyof typeof kinds | readonly (keyof typeof kinds)[];
};
type Options = Parameters<typeof recordEffects>[1];

// The effective level in the class that gave the current class ability.
export const sourceClassLevel: Amount = { kind: "sourceLevel" };

function specialAbility(component: string, spec: SpecialAbility, options: Options, marks: CatalogRecord["tags"] = []): CatalogRecord {
  const { fields, tags, programs, grants, analysis } = recordEffects(spec, options);
  const { dc, value, showValue } = spec;
  if (showValue && value === undefined) throw Error("No value to show: " + spec.name);
  return {
    identity: spec, component, programs, fields, grants, analysis,
    tags: [
      ...(spec.type ? [tag("AbilType", types[spec.type])] : []),
      ...[spec.kind ?? []].flat().map(kind => tag("SpecType", kinds[kind])), ...marks, ...tags,
      ...(dc ? [tag("StandardDC", saves[dc])] : []),
      ...(showValue ? [tag("LvNameApp", shown[showValue])] : []),
    ],
  };
}

export const racialAbility = (spec: SpecialAbility) =>
  specialAbility("RaceSpec", spec, { guards: [disabled] }, [tag("Helper", "ShowSpec")]);

// Hero Lab sets ShowSpec after it counts levels, so earlier phases compare the level themselves.
const beforeLevels = new Set(["First", "PreLevel"]);
export function classAbility({ optionFor, ...spec }: SpecialAbility & { optionFor?: readonly RecordRef<"class" | "archetype">[] }): CatalogRecord {
  if (optionFor && !optionFor.length) throw Error("Expected a class menu: " + spec.name);
  const source = linked(root, optionFor ? "table" : "varies");
  const sourceLevel = sum(numberField("cTotalLev", source), numberField("xExtraLev"), numberField("xEffectLev"));
  const reached = (phase: string) => stopIf(beforeLevels.has(phase)
    ? lt(sourceLevel, tagNumber(self, "ClSpecWhen")) : absent(tagValue(self, "Helper", "ShowSpec")));
  return specialAbility(optionFor ? "CustomSpec" : "ClSpecial", spec,
    { sourceLevel, guards: phase => [disabled, ...(optionFor ? [] : [reached(phase)])] },
    (optionFor ?? []).map(menu => tag("SpecSource", recordId(menu))));
}
