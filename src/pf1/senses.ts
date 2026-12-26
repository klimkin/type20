import { lookup } from "./validation";
import { grant, type Feature } from "../adjustment";
import { abilities } from "./references";
import type { Energy } from "./creature";

const rated = (id: string, name: string) => (amount: number): Feature<"ability"> => {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw Error("Expected a positive rating for " + name);
  return { kind: "grant", id, recordType: "ability", properties: { Value: String(amount) } };
};

export const rangedSenses = {
  darkvision: rated("raDarkVis", "darkvision"), blindsense: rated("rBlindsen", "blindsense"),
  tremorsense: rated("xTremorsen", "tremorsense"), jet: rated("raJet", "jet"),
};
export const senses = {
  lowLight: grant(abilities.lowLight), scent: grant(abilities.scent),
  darkvision: rangedSenses.darkvision, blindsense: rangedSenses.blindsense, tremorsense: rangedSenses.tremorsense,
};
export const energy = { acid: "Acid", cold: "Cold", electricity: "Elec", fire: "Fire", sonic: "Soni" };
export const energyResistance = (type: Energy, amount: number) => rated("xDamRs" + lookup(energy, type, "energy type"), type + " resistance")(amount);
