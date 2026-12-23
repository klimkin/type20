import { add, type Action, type Amount, type Host } from "../adjustment";
import { stopIf } from "../compiler/effects";
import { absent, linked, lt, numberField, root, self, sum, tagNumber, tagValue } from "../compiler/expressions";
import { link, tag, type CatalogRecord, type Identity, type Link } from "../compiler/records";
import { recordEffects, type Toggle } from "./record-effects";
import { disabled } from "./traits";

const types = { extraordinary: "Extra", supernatural: "Super", spellLike: "SpellLike" };
const kinds = {
  attack: "Attack", defense: "Defense", weakness: "Weakness", aura: "Aura", skill: "Skill",
  sense: "Sense", immunity: "Immune", movement: "Movement",
};
const saves = {
  strength: "aSTR", dexterity: "aDEX", constitution: "aCON", intelligence: "aINT", wisdom: "aWIS", charisma: "aCHA",
};
const periods = { day: "Day", roundsPerDay: "DayRound" };
const shown = { plain: "AppValue", signed: "SignAppVal" };
type SpecialAbility = Identity & {
  dc?: keyof typeof saves; value?: Amount; showValue?: keyof typeof shown;
  uses?: Readonly<{ count: Amount; per: keyof typeof periods }>;
  type?: keyof typeof types; kind?: keyof typeof kinds | readonly (keyof typeof kinds)[];
  grants?: readonly Link[]; toggle?: Toggle; effects?: readonly Action[];
};
type Options = Parameters<typeof recordEffects>[1];

// The effective level in the class that gave the current class ability.
export const sourceClassLevel: Amount = { kind: "sourceLevel" };

function specialAbility(component: string, spec: SpecialAbility, options: Options, marks: CatalogRecord["tags"] = []): CatalogRecord {
  const { fields, tags, programs } = recordEffects(spec, options);
  const { dc, value, showValue, uses } = spec;
  if (showValue && value === undefined) throw Error("No value to show: " + spec.id);
  const own: Host = { kind: "host", type: "ability" };
  const raise = (field: string, amount: Amount) => add({ kind: "stat", target: own, field, step: "abilityValue" }, amount);
  const constant = typeof uses?.count === "number";
  // Values and uses stay visible while the toggle is off.
  const numbers = recordEffects({ id: spec.id, effects: [
    ...(value !== undefined ? [raise("abValue", value)] : []),
    ...(uses && !constant ? [raise("trkMax", uses.count)] : []),
  ] }, { ...options, host: { ref: own, target: self } });
  return {
    identity: spec, component, programs: [...numbers.programs, ...programs],
    fields: { ...fields, ...(typeof uses?.count === "number" ? { trkMax: uses.count } : {}) },
    tags: [
      ...(spec.type ? [tag("AbilType", types[spec.type])] : []),
      ...[spec.kind ?? []].flat().map(kind => tag("SpecType", kinds[kind])), ...marks, ...tags,
      ...(dc ? [tag("StandardDC", saves[dc])] : []),
      ...(showValue ? [tag("LvNameApp", shown[showValue])] : []),
      ...(uses ? [tag("User", "Tracker"), tag("Usage", periods[uses.per])] : []),
    ],
    grants: (spec.grants ?? []).map(target => link(target, [tag("thing", "skipprereq")])),
  };
}

export const racialAbility = (spec: SpecialAbility) =>
  specialAbility("RaceSpec", spec, { guards: [disabled] }, [tag("Helper", "ShowSpec")]);

// Hero Lab sets ShowSpec after it counts levels, so earlier phases compare the level themselves.
const beforeLevels = new Set(["First", "PreLevel"]);
export function classAbility({ optionFor, ...spec }: SpecialAbility & { optionFor?: readonly string[] }): CatalogRecord {
  if (optionFor && !optionFor.length) throw Error("Expected a class menu: " + spec.id);
  const source = linked(root, optionFor ? "table" : "varies");
  const sourceLevel = sum(numberField("cTotalLev", source), numberField("xExtraLev"), numberField("xEffectLev"));
  const reached = (phase: string) => stopIf(beforeLevels.has(phase)
    ? lt(sourceLevel, tagNumber(self, "ClSpecWhen")) : absent(tagValue(self, "Helper", "ShowSpec")));
  return specialAbility(optionFor ? "CustomSpec" : "ClSpecial", spec,
    { sourceLevel, guards: phase => [disabled, ...(optionFor ? [] : [reached(phase)])] },
    (optionFor ?? []).map(menu => tag("SpecSource", menu)));
}
