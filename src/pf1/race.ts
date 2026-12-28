import { node, inspect } from "../adjustment/nodes";
import { type NonEmpty, checkShape } from "../compiler/identity";
import { abilities, creatureTypes } from "./references";
import {
  above, chooseDefinition, record, definitionIs, forEach, forEachBootstrap, hasBootstrap,
  idOf, nameOf, tagNames, when, type Action, type Amount, type DefinitionRef, type NativeRecord, type Label, type Minion, type Predicate,
} from "../adjustment";
import { definitionValue } from "../adjustment/read";
import { drawNative, type Row } from "../dsl";
import { debug, format, matchAll, present, recordId, tagValue, textField, type Numeric, type Target } from "../program";
import { definitionCriteria } from "./definition-filter";
import { components } from "./components";
import { sizes, type RaceKind, type NaturalAttack, type Size } from "./creature";
import { lookup } from "./validation";
import { attacks, naturalAttacksFor } from "./natural-attacks";

export const movement = { climb: "xClimb", fly: "xFly", swim: "xSwim", burrow: "xBurrow" };
type Movement = keyof typeof movement;

// Experimental. Use only for races with distinct, directly linked movement modes.
export function chooseRaceActor<const T extends readonly string[]>(id: string, races: NonEmpty<T>, modes: readonly Movement[] = []) {
  checkShape<{ races: readonly string[]; modes: readonly Movement[] }>({ races, modes }, { races: "array", modes: "array" }, "Race actor " + id);
  if (!races.length) throw Error("Empty definition filter for race choices on " + id + ", received []");
  const input = chooseDefinition(components.races, { groups: { thingid: races } });
  return readActor({ id, race: { input, directSpeeds: modes.map(mode => lookup(movement, mode, "movement")) } });
}

// An attached actor is a separate character in the portfolio.
export function raceActor(id: string, fixedRace?: string) {
  return readActor(fixedRace === undefined ? { id } : { id, race: fixedRace });
}

function readActor(minion: Minion) {
  const has = (ref: NativeRecord): Predicate => node({ kind: "exists", minion, id: ref.id, displayName: ref.displayName ?? ref.id });
  return {
    minion, inputs: typeof minion.race === "object" ? [minion.race.input] : [],
    races: { ...components.races, minion },
    naturalAttacks: naturalAttacksFor(minion),
    racialAbilities: { ...components.racialAbilities, minion },
    forEachMovement(apply: (mode: Movement, speed: Amount) => readonly Action[]) {
      return (Object.keys(movement) as Movement[]).map(mode => forEach({
        ...components.abilities, minion,
        filters: [{ type: "ability", group: "thingid", tag: movement[mode] }],
      }, target => {
        const speed: Amount = node({ kind: "stat", target, field: "abValue", step: "actorSummary" });
        return [when(above(speed, 0), ...apply(mode, speed))];
      }));
    },
    hasPounce: has(abilities.pounce), hasGrab: has(abilities.grab), hasScent: has(abilities.scent),
    hasLowLightVision: has(abilities.lowLight),
  } as const;
}

// Race definitions expose links. The actual weapons on a hero carry the
// race-specific damage dice and attack counts.
export function raceDefinition(id: string) {
  return readRace(record(components.races, id));
}

function typeId(type: RaceKind) {
  const known = lookup(creatureTypes, type?.key, "race type");
  if (known.id !== type.id || type.recordType !== "creatureType") throw Error("Expected a creature type");
  return known.id;
}
type RaceFilter = { types?: readonly RaceKind[]; sizes?: readonly Size[] };

function raceQuery(filter: RaceFilter) {
  return chooseDefinition(components.races, {
    groups: {
      ...(filter.types && { HasType: filter.types.map(typeId) }),
      ...(filter.sizes && { RaceSize: filter.sizes.map(size => lookup(sizes, size, "creature size")) }),
    },
    exclude: [{ group: "component", tag: "BaseComp" }, { group: "Helper", tag: "Obsolete" }],
  });
}

export function chooseRace<const T extends readonly RaceKind[], const S extends readonly Size[]>(filter: { types?: NonEmpty<T>; sizes?: NonEmpty<S> } = {}) {
  checkShape<RaceFilter>(filter, { types: "array?", sizes: "array?" }, "Race filter");
  const input = raceQuery(filter);
  return { input, ...readRace(input) };
}

type RaceDraw = RaceFilter & { types: readonly RaceKind[]; count: number; replacement: boolean; trace?: string };
export function drawRaces<const T extends RaceDraw["types"], const S extends readonly Size[]>(options: RaceDraw & {
  types: NonEmpty<T>; sizes?: NonEmpty<S>;
}) {
  checkShape<RaceDraw>(options, {
    types: "array", sizes: "array?", count: "value", replacement: "boolean", trace: "string?",
  }, "Race draw");
  const query = raceQuery(options);
  const { types: kinds,count,replacement,trace } = options;
  if (!kinds?.length || new Set(kinds.map(typeId)).size !== kinds.length) throw Error("Expected distinct race types");
  const draw = drawNative({
    source: components.races,from: "definitions",count,replacement,
    filter: matchAll(...definitionCriteria(inspect(query))),
    ...(trace && { observe: (race: Target,index: Numeric) =>
      [debug(format(trace+" ",index," ",recordId(race)," ",textField("name",race)))] }),
  });
  return {
    classify(rows: Record<T[number]["key"],Row>) {
      for (const kind of kinds) if (!rows[kind.key as T[number]["key"]]) throw Error("Missing race outcome: " + kind.key);
      // The query guarantees a match. The last type is the fallback.
      return draw.classify(kinds.slice(0,-1).map(kind => ({
        when: race => present(tagValue(race,"HasType",kind.id)),
        row: rows[kind.key as T[number]["key"]],
      })),rows[kinds.at(-1)!.key as T[number]["key"]]);
    },
  };
}

function readRace(race: DefinitionRef<"race">) {
  const reach = definitionValue(race, "rReach");
  const space = definitionValue(race, "rSpace");
  return {
    id: idOf(race), name: nameOf(race), is: (ref: string | NativeRecord<"race">) => definitionIs(race, ref),
    size: tagNames(race, "RaceSize"), type: tagNames(race, "HasType"),
    speed: definitionValue(race, "rSpeed"),
    reach, hasExplicitReach: above(reach, -1),
    space, hasExplicitSpace: above(space, -1),
    hasPounce: hasBootstrap(race, abilities.pounce),
    hasLowLightVision: hasBootstrap(race, abilities.lowLight),
    hasNaturalAttack: (kind: NaturalAttack["kind"]) => hasBootstrap(race, lookup(attacks, kind, "natural attack")),
    forEachAttackLink: (apply: (link: { name: Label; diceTags: Label; countTags: Label }) => readonly Action[]) =>
      forEachBootstrap(race, child => apply({
        name: nameOf(child), diceTags: tagNames(child, "wMain"), countTags: tagNames(child, "Value"),
      }), components.naturalWeapons),
    forEachLink: (apply: (link: { name: Label; id: Label }) => readonly Action[]) =>
      forEachBootstrap(race, child => apply({ name: nameOf(child), id: idOf(child) })),
  } as const;
}
