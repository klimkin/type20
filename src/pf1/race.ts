import {
  above, chooseDefinition, record, definitionIs, definitionValue, forEach, forEachBootstrap, hasBootstrap,
  idOf, nameOf, tagNames, when, type Action, type Amount, type DefinitionRef, type Label, type Minion, type Predicate,
} from "../adjustment";
import { components, records } from "./components";
import type { RaceKind, NaturalAttack, Size } from "./creature";
import { attacks, naturalAttacksFor } from "./natural-attacks";

export const movement = { climb: "xClimb", fly: "xFly", swim: "xSwim", burrow: "xBurrow" };
type Movement = keyof typeof movement;

// Experimental. Use only for races with distinct, directly linked movement modes.
export function chooseRaceActor(id: string, races: readonly string[], modes: readonly Movement[] = []) {
  const input = chooseDefinition(components.races, { groups: { thingid: races } });
  return readActor({ id, race: { input, directSpeeds: modes.map(mode => movement[mode]) } });
}

// An attached actor is a separate character in the portfolio.
export function raceActor(id: string, fixedRace?: string) {
  return readActor(fixedRace === undefined ? { id } : { id, race: fixedRace });
}

function readActor(minion: Minion) {
  const has = (id: string): Predicate => ({ kind: "exists", minion, id });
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
        const speed: Amount = { kind: "stat", target, field: "abValue", step: "actorSummary" };
        return [when(above(speed, 0), ...apply(mode, speed))];
      }));
    },
    hasPounce: has(records.pounce.id), hasGrab: has(records.grab.id), hasScent: has(records.scent.id),
    hasLowLightVision: has(records.lowLight.id),
  } as const;
}

// Race definitions expose links. The actual weapons on a hero carry the
// race-specific damage dice and attack counts.
export function raceDefinition(id: string) {
  return readRace(record(components.races, id));
}

const types = { animal: "tpAnimal", "magical beast": "tpMagBeast" };
const sizes: Record<Size, string> = {
  diminutive: "Dimin13", tiny: "Tiny12", small: "Small11", medium: "Medium0", large: "Large1", huge: "Huge2",
};
export function chooseRace(filter: { types?: readonly RaceKind[]; sizes?: readonly Size[] } = {}) {
  const input = chooseDefinition(components.races, {
    groups: {
      ...(filter.types && { HasType: filter.types.map(type => types[type]) }),
      ...(filter.sizes && { RaceSize: filter.sizes.map(size => sizes[size]) }),
    },
    exclude: [{ group: "component", tag: "BaseComp" }, { group: "Helper", tag: "Obsolete" }],
  });
  return { input, ...readRace(input) };
}

function readRace(race: DefinitionRef<"race">) {
  const reach = definitionValue(race, "rReach");
  const space = definitionValue(race, "rSpace");
  return {
    id: idOf(race), name: nameOf(race), is: (id: string) => definitionIs(race, id),
    size: tagNames(race, "RaceSize"), type: tagNames(race, "HasType"),
    speed: definitionValue(race, "rSpeed"),
    reach, hasExplicitReach: above(reach, -1),
    space, hasExplicitSpace: above(space, -1),
    hasPounce: hasBootstrap(race, records.pounce),
    hasLowLightVision: hasBootstrap(race, records.lowLight),
    hasNaturalAttack: (kind: NaturalAttack["kind"]) => hasBootstrap(race, attacks[kind]),
    forEachAttackLink: (apply: (link: { name: Label; diceTags: Label; countTags: Label }) => readonly Action[]) =>
      forEachBootstrap(race, child => apply({
        name: nameOf(child), diceTags: tagNames(child, "wMain"), countTags: tagNames(child, "Value"),
      }), components.naturalWeapons),
    forEachLink: (apply: (link: { name: Label; id: Label }) => readonly Action[]) =>
      forEachBootstrap(race, child => apply({ name: nameOf(child), id: idOf(child) })),
  } as const;
}
