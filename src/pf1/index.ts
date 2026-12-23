import { modifier, type Check } from "../dsl";
export * from "../adjustment";
export * from "./adjustments";
export * from "./forms";
export { chooseRace, chooseRaceActor, raceActor, raceDefinition } from "./race";
export type * from "./creature";
export * from "./components";
export * from "./catalog";
export * from "./creatures";
export { hitDice } from "./traits";
export * from "./powers";
export * from "./items";


export { effectPools, effectTarget, drawNative, draw, drawOnce, spellAdjustment, toggleAdjustment } from "../dsl";
export { alignments, byAlignment, type Alignment } from "./alignment";

const d20Checks = {
  attack: { key: "A", label: "Attack", picks: ["Attack"] },
  reflex: { key: "R", label: "Reflex", picks: ["svRef"] },
  fortitude: { key: "F", label: "Fortitude", picks: ["svFort"] },
  skills: { key: "S", label: "Skills", picks: ["AllSkills"] },
  will: { key: "W", label: "Will", picks: ["svWill"] },
  initiative: { key: "I", label: "Initiative", picks: ["Initiative"] },
} as const satisfies Record<string, Check>;

export const checks = {
  ...d20Checks,
  anyD20: {
    key: "D",
    label: "Any d20",
    picks: Object.values(d20Checks).flatMap((check) => check.picks),
  },
} as const satisfies Record<string, Check>;

// Keep the one-character keys stable for saved characters.
function code(keys: string, n: number) {
  if (!Number.isInteger(n) || n < 1 || n > keys.length)
    throw RangeError("Expected a magnitude from 1 to " + keys.length);
  return keys.charAt(n - 1);
}

export function luck(n: number) {
  return modifier({
    key: code("123456789", n),
    field: "BonLuck",
    operation: "maximum",
    delta: n,
    label: `+${n} luck`,
  });
}

export function penalty(n: number) {
  return modifier({
    key: code("-BCDEFGHI", n),
    field: "Penalty",
    operation: "add",
    delta: -n,
    label: `-${n}`,
  });
}

export function morale(n: number) {
  return modifier({
    key: code("LMNOPQRST", n),
    field: "BonMorale",
    operation: "maximum",
    delta: n,
    label: `+${n} morale`,
  });
}
export * as program from "../program";
