import { node } from "../adjustment/nodes";
import { type NonEmpty, checkObject, describeInput, ruleLabel, withRuleContext } from "../compiler/identity";
import { referenceId, recordHeader, type Identity, lookup } from "./validation";
import { abilityId, type AbilityScore } from "./checks";
import type { Amount } from "../adjustment";
import { call, set, stopIf } from "../compiler/effects";
import { at } from "../compiler/program";
import {
  absent, fieldTest, focus, hasFocus, linked, lt, numberField, present, root, self, sum, tagNumber, tagValue, type Target,
} from "./expressions";
import { tag, type RecordRef, type CatalogRecord } from "../compiler/records";
import { effectShape, recordEffects, type RecordOptions } from "./record-effects";
import { disabled } from "./traits";

const types = { extraordinary: "Extra", supernatural: "Super", spellLike: "SpellLike" };
const kinds = {
  attack: "Attack", defense: "Defense", weakness: "Weakness", aura: "Aura", skill: "Skill",
  sense: "Sense", immunity: "Immune", movement: "Movement",
};
const shown = { plain: "AppValue", signed: "SignAppVal" };
type SpecialAbility<K extends string, D extends "record" | "progression" = "record"> = Identity<K> & RecordOptions<D> & {
  dc?: AbilityScore;
  type?: keyof typeof types; kind?: keyof typeof kinds | readonly (keyof typeof kinds)[];
} & ({ value: Amount; showValue?: keyof typeof shown } | { value?: never; showValue?: never });
type Options = Parameters<typeof recordEffects>[1];

// The effective level in the class that gave the current class ability.
export const sourceClassLevel: Amount = node({ kind: "sourceLevel" });

type AbilityComponent = "RaceSpec" | "CustomSpec" | "ClSpecial";
function specialAbility<C extends AbilityComponent>(
  component: C, spec: SpecialAbility<"ability" | "classAbility">, options: Options, marks?: CatalogRecord["tags"],
): CatalogRecord<C>;
function specialAbility(
  component: AbilityComponent, spec: SpecialAbility<"ability" | "classAbility">, options: Options, marks: CatalogRecord["tags"] = [],
): CatalogRecord<AbilityComponent> {
  const header = recordHeader(component, spec, {
    ...effectShape, dc: "string?", value: "value?", showValue: "string?", type: "string?", kind: "value?",
  });
  const { fields, tags, programs, grants, analysis } = recordEffects(spec, options);
  const { dc, value, showValue, id, name } = spec;
  if (showValue && value === undefined) throw Error(ruleLabel(id, name) + " — No value to show: " + name + ", showValue " + describeInput(showValue) + ", value undefined");
  return {
    ...header, programs, fields, grants, analysis,
    tags: [
      ...(spec.type !== undefined ? [tag("AbilType", lookup(types, spec.type, "ability type", spec))] : []),
      ...[spec.kind ?? []].flat().map(kind => tag("SpecType", lookup(kinds, kind, "ability kind", spec))), ...marks, ...tags,
      ...(dc !== undefined ? [tag("StandardDC", withRuleContext(ruleLabel(spec.id, spec.name) + " dc", () => abilityId(dc)))] : []),
      ...(showValue !== undefined ? [tag("LvNameApp", lookup(shown, showValue, "display format", spec))] : []),
    ],
  };
}

export const racialAbility = (spec: SpecialAbility<"ability">) =>
  specialAbility("RaceSpec", spec, { guards: [disabled] }, [tag("Helper", "ShowSpec")]);

type ClassAbility<T extends readonly ClassMenu[]> =
  | (SpecialAbility<"classAbility", "progression"> & { optionFor?: never })
  | (SpecialAbility<"classAbility"> & { optionFor: NonEmpty<T> });
type ClassMenu = RecordRef<"class" | "archetype">;

// Hero Lab sets ShowSpec after it counts levels, so earlier phases compare the level themselves.
const beforeLevels = new Set(["First", "PreLevel"]);
const effectiveLevel = (source: Target) =>
  sum(numberField("cTotalLev", source), numberField("xExtraLev"), numberField("xEffectLev"));

export function classAbility<const T extends readonly ClassMenu[]>(input: ClassAbility<T>): CatalogRecord<"CustomSpec" | "ClSpecial"> {
  checkObject(input, "Class ability");
  const { optionFor, ...spec } = input;
  if ("optionFor" in input && (!Array.isArray(optionFor) || !optionFor.length)) throw Error(ruleLabel(spec.id, spec.name) + " — Expected a class menu: " + spec.name + ", optionFor received " + describeInput(optionFor));
  const source = linked(root, optionFor ? "table" : "varies");
  const sourceLevel = effectiveLevel(source);
  const reached = (phase: string) => stopIf(beforeLevels.has(phase)
    ? lt(sourceLevel, tagNumber(self, "ClSpecWhen")) : absent(tagValue(self, "Helper", "ShowSpec")));
  const result = specialAbility(optionFor ? "CustomSpec" : "ClSpecial", spec,
    { sourceLevel, grantSource: optionFor ? "record" : "progression",
      guards: phase => [disabled, ...(optionFor ? [] : [reached(phase)])] },
    (optionFor ?? []).map(menu => tag("SpecSource", withRuleContext(ruleLabel(spec.id, spec.name) + " optionFor", () => referenceId(menu, "class", "archetype")))));
  if (optionFor || !result.grants?.length) return result;

  // Archetypes mark replaced entries during First. Languages initialize
  // at PreLevel/10000, before ShowSpec. Check each entry's own class.
  const flag = "abValue5";
  const condition = { stage: { phase: "PreLevel", priority: 9999 } as const, test: fieldTest(flag, present) };
  const eligible = at({ phase: "PreLevel", priority: 9998 }, [
    set(numberField(flag), 0), disabled,
    call("foctoclass"), stopIf(absent(hasFocus)),
    stopIf(lt(effectiveLevel(focus), tagNumber(self, "ClSpecWhen"))),
    set(numberField(flag), 1),
  ]);
  return { ...result, programs: [eligible, ...result.programs ?? []], grants: result.grants.map(g => ({ ...g, condition })) };
}
