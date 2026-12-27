import { adjustment } from "type20/pf1";
import { creatureForm, polymorph, type CreatureForm } from "type20/custom-forms";

// A homebrew spell with a fixed menu. The caster chooses one form, and
// every form grants low-light vision and melds ordinary armor and shields.
const shapes: CreatureForm[] = [
  { id: "tT20Fox", name: "Dusk fox", size: "small", speed: 30, dexterity: 2,
    attacks: [{ kind: "bite", damage: "1d4" }] },
  { id: "tT20Cat", name: "Crag cat", size: "medium", speed: 30, strength: 2, naturalArmor: 2,
    movement: { climb: 20 }, senses: ["scent"],
    attacks: [{ kind: "bite", damage: "1d6" }, { kind: "claws", count: 2, damage: "1d3" }] },
  { id: "tT20Kite", name: "Four-clawed kite", size: "large", speed: 10, dexterity: -2,
    movement: { fly: 30 }, attacks: [{ kind: "claws", count: 4, damage: "1d3" }] },
  { id: "tT20Bull", name: "Moon bull", size: "large", speed: 40, strength: 4,
    attacks: [{ kind: "gore", damage: "1d8" }, { kind: "trample", damage: "1d6" }] },
];

export const outputName = "Twilight-Forms";
export default adjustment({
  id: "pT20Dusk", name: "Twilight forms", placement: "spell",
  help: "For Small or Medium heroes. Choose one form and use the spell's save DC for trample.",
  effects: polymorph(),
  profiles: shapes.map(shape => creatureForm({ ...shape, polymorph: true, senses: ["lowLight", ...(shape.senses ?? [])] })),
});
