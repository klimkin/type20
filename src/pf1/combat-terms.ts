const maneuvers = {
  bullRush: "manBullRus", dirtyTrick: "manDirtTri", disarm: "manDisarm", drag: "manDrag", grapple: "manGrapple",
  overrun: "manOverrun", reposition: "manReposit", steal: "manSteal", sunder: "manSunder", trip: "manTrip",
};
const damageTypes = { bludgeoning: "B", piercing: "P", slashing: "S" };

export type CombatManeuver = keyof typeof maneuvers;
export type DamageType = keyof typeof damageTypes;

export function maneuverId(name: CombatManeuver) {
  if (!Object.hasOwn(maneuvers, name)) throw Error("Unknown combat maneuver: " + name);
  return maneuvers[name];
}

export function damageTag(type: DamageType) {
  if (!Object.hasOwn(damageTypes, type)) throw Error("Unknown damage type: " + type);
  return damageTypes[type];
}
