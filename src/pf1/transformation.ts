import { special, type Feature, type Profile } from "../adjustment";
import type { Creature, Maneuver, NaturalAttack, Power, Size } from "./creature";
import { creatureForm, polymorphGroup, type CreatureForm } from "./forms";

type Changes = Pick<CreatureForm, "strength" | "dexterity" | "constitution" | "naturalArmor">;
type Special = Extract<Power, "poison" | "breath weapon" | "roar">;
export type PowerNotes = Readonly<Record<string, Partial<Record<Special, string>>>>;
export type Transformation = Readonly<{
  bodies: Partial<Record<Creature["kind"], Partial<Record<Size, Changes>>>>;
  climb: number; swim: number; fly: number; maneuver: Maneuver; burrow?: number;
  darkvision: number; blindsense?: number; tremorsense?: number;
  powers: readonly (Power | "jet" | "rake" | "rend" | "trample" | "constrict" | "spikes")[];
  resistance?: number;
}>;

const flight: Maneuver[] = ["clumsy", "poor", "average", "good", "perfect"];
const conditional = new Set<NaturalAttack["kind"]>(["constrict", "rake", "rend", "trample", "spikes"]);
const short = { poison: "P", "breath weapon": "B", roar: "R" };
const limited = (value?: number, cap?: number) => Math.min(value ?? 0, cap ?? 0);

export function transformationProfiles(prefix: string, catalog: readonly Creature[], policy: Transformation,
  notes: PowerNotes = {}): Profile[] {
  const allowed = new Set<string>(policy.powers);
  const result: Profile[] = [];
  for (const creature of catalog) {
    const { kind, size, name, speed, key } = creature;
    const changes = policy.bodies[kind]?.[size];
    if (!changes) continue;
    const id = prefix + key;
    const movement: NonNullable<CreatureForm["movement"]> = {};
    for (const mode of ["fly", "swim", "climb", "burrow"] as const) {
      const distance = limited(creature[mode], policy[mode]);
      if (distance) movement[mode] = distance;
    }
    const maneuver = movement.fly && creature.maneuver
      ? flight[Math.min(flight.indexOf(creature.maneuver), flight.indexOf(policy.maneuver))] : undefined;
    const ranges = {
      darkvision: limited(creature.darkvision, policy.darkvision),
      blindsense: limited(creature.blindsense ?? creature.blindsight, policy.blindsense),
      tremorsense: limited(creature.tremorsense, policy.tremorsense),
      jet: allowed.has("jet") ? creature.jet ?? 0 : 0,
    };
    const senses: ("lowLight" | "scent")[] = [];
    if (creature.lowLight) senses.push("lowLight");
    if (creature.scent) senses.push("scent");
    const attacks = creature.attacks.filter(a => !conditional.has(a.kind) || allowed.has(a.kind));
    const grants: Feature[] = [];
    const powers: NonNullable<CreatureForm["powers"]>[number][] = [];
    const abilities = creature.abilities?.filter(a => allowed.has(a)) ?? [];
    for (const ability of abilities) {
      if (ability === "poison" || ability === "breath weapon" || ability === "roar") {
        const detail = notes[name]?.[ability];
        if (!detail) throw Error(`Missing ${ability} details for ${name}`);
        grants.push(special(id + short[ability], name + " " + ability, detail + " Use the spell's save DC."));
      } else powers.push(ability);
    }
    const resistance: NonNullable<CreatureForm["resistance"]> = {};
    if (policy.resistance) {
      for (const element of creature.protection ?? []) resistance[element] = policy.resistance;
    }
    const vulnerable = policy.resistance ? creature.vulnerable ?? [] : [];
    const notesForAttacks = creature.otherAttacks?.filter(a => !a.includes("tongue") || allowed.has("grab")) ?? [];
    if (creature.reachNote) notesForAttacks.push("Reach " + creature.reachNote);
    if (notesForAttacks.length) {
      grants.push(special(id + "A", name + " attacks", notesForAttacks.join(", ") + ". Resolve separately."));
    }
    const details = [
      `${size} ${kind} (Bestiary ${creature.book})`,
      `Speed ${speed} ft.`, ...Object.entries(movement).map(([mode, feet]) => `${mode} ${feet} ft.`),
      ...senses.map(s => s === "lowLight" ? "low-light vision" : s),
      ...Object.entries(ranges).filter(([, feet]) => feet).map(([mode, feet]) => `${mode} ${feet} ft.`),
      ...attacks.map(a => `${a.count ?? 1} ${a.kind} ${a.damage}`), ...notesForAttacks, ...abilities,
      ...Object.entries(resistance).map(([element, n]) => `resist ${element} ${n}`),
      ...vulnerable.map(e => "vulnerable to " + e),
    ];
    result.push(creatureForm({
      id, name, help: details.join(", "), size, speed, reach: creature.reach, ...changes, movement, ...(maneuver ? { maneuver } : {}),
      ranges, senses, attacks, powers, grants, resistance, vulnerable, attackTag: polymorphGroup,
    }));
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, "en"));
}
