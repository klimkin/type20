import {
  above, definition, definitionValue, forEachBootstrap, hasBootstrap, idOf, nameOf, tagNames,
  type Action, type Label,
} from "../adjustment";
import type { NaturalAttack } from "./creature";
import { attacks } from "./natural-attacks";

// Race definitions expose links. The actual weapons on a hero carry the
// race-specific damage dice and attack counts.
export function raceDefinition(id: string) {
  const race = definition(id, "BaseRace");
  const reach = definitionValue(race, "rReach");
  const space = definitionValue(race, "rSpace");
  return {
    id: idOf(race), name: nameOf(race),
    size: tagNames(race, "RaceSize"), type: tagNames(race, "HasType"),
    speed: definitionValue(race, "rSpeed"),
    reach, hasExplicitReach: above(reach, -1),
    space, hasExplicitSpace: above(space, -1),
    hasPounce: hasBootstrap(race, "raPounce"),
    hasLowLightVision: hasBootstrap(race, "raLowLight"),
    hasNaturalAttack: (kind: NaturalAttack["kind"]) => hasBootstrap(race, attacks[kind]),
    forEachLink: (apply: (link: { name: Label; id: Label }) => readonly Action[]) =>
      forEachBootstrap(race, child => apply({ name: nameOf(child), id: idOf(child) })),
  } as const;
}
