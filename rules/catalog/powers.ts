import type { PowerNotes } from "type20/pf1";

// Saving throws use the caster's polymorph DC. Do not import the monster's DC.
const savesText = { 1: "One save cures.", 2: "Two consecutive saves cure.", anyTwo: "Two saves cure." };
const venom = (effect: string, rounds = 6, saves: keyof typeof savesText = 1) => ({
  poison: `Fortitude each round for ${rounds} rounds. ${effect}. ${savesText[saves]}`,
});
const breathe = (effect: string) => ({ "breath weapon": effect + " Recharge in 1d4 rounds." });

export const powers: PowerNotes = {
  Amphisbaena: venom("1d3 Con"),
  Aranea: venom("1d3 Str"),
  Compsognathus: venom("1d2 Str", 4),
  Cytillipede: venom("1d3 Dex, dazed and memory lapse"),
  "Death Worm": { ...venom("1d2 Con", 6, "anyTwo"), ...breathe("30 ft. line, 8d6 acid. Reflex halves.") },
  Dimorphodon: venom("1d2 Str", 4),
  "Emperor Cobra": venom("1d3 Con", 6, 2),
  "Giant Octopus": venom("1d3 Str", 6, "anyTwo"),
  "Giant Toad": venom("1d2 Wis on skin contact", 4),
  "Juvenile Seps": venom("1d4 acid and 1d2 Con", 10, 2),
  Megalania: venom("1d4 Dex", 6, 2),
  "Monitor Lizard": { poison: "After 1 minute, Fortitude hourly for 6 hours. 1d2 Dex. One save cures." },
  Nue: venom("1d4 Str from the smaller bite", 6, 2),
  Octopus: venom("1 Str"),
  Peuchen: venom("1d4 Dex", 6, 2),
  "Phase Spider": venom("1d2 Con", 8, 2),
  Platypus: venom("1 nonlethal damage from spur", 4),
  "Poison Frog": venom("1d2 Con"),
  "Spider Eater": { poison: "Sting. Fortitude every minute for 6 minutes. Paralysis for 1 minute. One save cures." },
  Stingray: venom("1d2 Dex and 1 Con", 4),
  Uraeus: {
    poison: "Fortitude each round for 2 rounds. Blinded and paralyzed for 1 round, then blinded for 2d4 rounds. Two consecutive saves cure.",
    ...breathe("30 ft. line per head. Blind for 1 round and expose to poison. Reflex negates. Track heads separately."),
  },
  "Venomous Snake": venom("1d2 Con"),
  Viper: venom("1d2 Con"),
  Catoblepas: breathe("60 ft. cone. Fortitude each round for 6 rounds against 1d6 Con. Three consecutive saves cure."),
  Chimera: breathe("6d8 energy damage in a line or cone determined by dragon head. Reflex halves."),
  "Dragon Horse": breathe("30 ft. cone. Choose 10d6 cold (Reflex halves), fog for 1 minute or severe wind."),
  Gorgon: { "breath weapon": "60 ft. cone. Fortitude or petrified. Repeat save each round. A second exposure while petrified makes it permanent. Recharge in 1d4+1 rounds." },
  Kamadan: breathe("30 ft. cone. Living creatures sleep for 5 minutes. Fortitude negates."),
  Kirin: breathe("15 ft. cone, 5d6 fire. Reflex halves."),
  Sleipnir: { "breath weapon": "30 ft. cone of prismatic spray. Three per day, recharge in 1d6 rounds." },
  "Winter Wolf": breathe("15 ft. cone, 6d6 cold. Reflex halves."),
  Androsphinx: { roar: "60 ft. burst excluding sphinxes. Three per day. First causes fear for 2d6 rounds. Second paralyzes and deafens for 1d4 rounds (Will negates both roars). Third deals 2d8 sonic and imposes -2d4 Str for 2d4 rounds, knocking smaller foes prone (Fortitude negates penalty and knockdown)." },
  Bunyip: { roar: "Hearing creatures of up to 4 HD within 100 ft. must save Will or panic for 2d4 rounds. Immune for 24 hours afterward." },
  Dragonne: { roar: "Every 1d4 rounds. Fortitude or fatigued within 120 ft., also deafened for 2d4 rounds within 30 ft. Dragonnes are immune." },
};
