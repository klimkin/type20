// Synthetic profiles test custom form compilation independently of native polymorphs.
import { adjustment, creatureForm, meldArmor, type CreatureForm } from "type20/pf1";

const shapes: CreatureForm[] = [
  { id: "tAgile", name: "Agile", size: "small", speed: 30, dexterity: 2,
    attacks: [{ kind: "bite", damage: "1d4" }] },
  { id: "tClimb", name: "Climber", size: "medium", speed: 30, strength: 2, naturalArmor: 2,
    movement: { climb: 20 }, senses: ["scent"],
    attacks: [{ kind: "bite", damage: "1d6" }, { kind: "claws", count: 2, damage: "1d3" }] },
  { id: "tGlide", name: "Glider", size: "large", speed: 10, dexterity: -2,
    movement: { fly: 30 }, attacks: [{ kind: "claws", count: 4, damage: "1d3" }] },
];

export default adjustment({
  id: "pCustom", name: "Custom shapes", effects: meldArmor(),
  profiles: shapes.map(shape => creatureForm({ ...shape, senses: ["lowLight", ...shape.senses ?? []] })),
});
