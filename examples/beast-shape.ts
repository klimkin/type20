// A small catalog for exercising four spell tiers. Only the listed features are modeled.
import { adjustment, creatureForm, meldArmor, type CreatureForm } from "type20/pf1";

type Entry = Omit<CreatureForm, "id"> & { key: string; tier: 1 | 2 | 3 | 4 };
const animals: readonly Entry[] = [
  {
    key: "Bab", tier: 1, name: "Baboon", size: "small", speed: 30, dexterity: 2, naturalArmor: 1,
    senses: ["lowLight"], attacks: [{ kind: "bite", damage: "1d4" }],
  },
  {
    key: "Leo", tier: 1, name: "Leopard", size: "medium", speed: 30, strength: 2, naturalArmor: 2,
    movement: { climb: 20 }, senses: ["lowLight", "scent"],
    attacks: [{ kind: "bite", damage: "1d6" }, { kind: "claws", count: 2, damage: "1d3" }],
  },
  {
    key: "Tig", tier: 2, name: "Dire tiger", size: "large", speed: 40,
    strength: 4, dexterity: -2, naturalArmor: 4, senses: ["lowLight", "scent"],
    attacks: [{ kind: "bite", damage: "2d6" }, { kind: "claws", count: 2, damage: "2d4" }],
  },
  {
    key: "Voo", tier: 3, name: "Voonith", size: "small", speed: 30, dexterity: 4, naturalArmor: 2,
    senses: ["lowLight", "scent"],
    attacks: [{ kind: "bite", damage: "1d6" }, { kind: "claws", count: 4, damage: "1d3" }],
  },
  {
    key: "Dra", tier: 4, name: "Dragonne", size: "large", speed: 40, movement: { fly: 30 },
    strength: 6, constitution: 2, dexterity: -2, naturalArmor: 6, senses: ["lowLight", "scent"],
    attacks: [{ kind: "bite", damage: "1d8" }, { kind: "claws", count: 2, damage: "1d6" }],
  },
];

function beastShape(tier: number, rank: string) {
  const tiers = [1, 2, 3, 4].slice(0, tier);
  const available = animals.filter(entry => tiers.includes(entry.tier));
  return adjustment({
    id: `pT20Beast${tier}`, name: `Beast Shape ${rank} (sample)`, placement: "spell",
    help: "Choose a form. Models size, physical bonuses, speed, selected senses and attacks, and armor melding. Other abilities are manual.",
    effects: meldArmor(),
    profiles: available.map(form => creatureForm({ ...form, id: `t20B${tier}${form.key}` })),
  });
}

export default ["I", "II", "III", "IV"].map((rank, index) => beastShape(index + 1, rank));
