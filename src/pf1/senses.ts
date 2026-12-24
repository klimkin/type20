import { grant, type Feature } from "../adjustment";
import { records } from "./components";
import type { Energy } from "./creature";

const rated = (id: string) => (amount: number): Feature => {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw Error("Expected a positive rating for " + id);
  return { kind: "grant", id, properties: { Value: String(amount) } };
};

export const rangedSenses = {
  darkvision: rated("raDarkVis"), blindsense: rated("rBlindsen"),
  tremorsense: rated("xTremorsen"), jet: rated("raJet"),
};
export const senses = {
  lowLight: grant(records.lowLight), scent: grant(records.scent),
  darkvision: rangedSenses.darkvision, blindsense: rangedSenses.blindsense, tremorsense: rangedSenses.tremorsense,
};
export const energy = { acid: "Acid", cold: "Cold", electricity: "Elec", fire: "Fire", sonic: "Soni" };
export const energyResistance = (type: Energy, amount: number) => rated("xDamRs" + energy[type])(amount);
