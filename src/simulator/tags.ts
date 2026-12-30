import type { ScriptRecord as Element } from "./catalog";

// This is the simulator's supported subset, independent of the emitter.
// Neither a script's spelling nor the character's current tags declare a name.
const scores = ["aSTR", "aDEX", "aCON", "aINT", "aWIS", "aCHA"];
const native = {
  Ability: ["iWild"],
  Alignment: ["Lawful", "NeutralLC", "Chaotic", "Good", "NeutralGE", "Evil"],
  ArmorCateg: ["Slows", "SlowsEx"],
  AttribCat: ["Physical", "Mental"],
  CalcAttr: scores,
  Classes: ["Cleric", "Druid", "Rogue"],
  CMBOver: scores,
  RanAttOver: scores,
  DescInfo: ["fClothCold", "gFurs"],
  EquipType: ["Armor", "Shield"],
  HasFeat: ["fImpFamil"],
  HasType: ["tpAnimal", "tpMagBeast", "tpOutsider"],
  Helper: [
    "AdjSpell", "AdjConfer", "AllwFormAb", "ChannelNeg", "ChannelPos", "Disabled", "Equipped",
    "FtDisable", "Keen", "NatAttSpec", "Obsolete", "PolyMelded", "ShowSpec", "SkCatKnow", "SpcDisable",
  ],
  Hero: [
    "AltAnimAdv", "EquipOff", "EqpBack", "EqpBody", "EqpEyes", "EqpFoot", "EqpHBand", "EqpHand", "EqpHead",
    "EqpNeck", "EqpRing", "EqpTorso", "EqpWaist", "EqpWrist", "ImpFamil", "Raging", "RageStance",
  ],
  Hide: ["Weapon", "Statblock"],
  IsAttr: scores,
  Maneuver: ["Clumsy", "Poor", "Average", "Good", "Perfect"],
  RaceGroup: ["Elf", "Troll"],
  Save: ["Fortitude", "Reflex", "Will"],
  SpecialTab: ["GRWondrous", "GRRing"],
  SpellType: ["cHelpClr", "cHelpDrd", "cHelpWiz"],
  User: ["Activation"],
  component: ["BaseArmor", "BaseComp", "BaseNatWep", "BaseRace", "BaseSkill", "BaseWep", "SelectHelp"],
  gType: ["Wonder", "Ring"],
  sLevel: ["3"],
  sDuration: ["Instant", "Permanent", "Concent", "Round", "Minute", "Hour", "PerLevel"],
  sRange: ["Personal", "Touch", "Close", "Medium", "Long", "Feet", "Fixed", "Unlimited"],
  sSchool: ["Abjur", "Conjur", "Divination", "Enchant", "Evocation", "Illusion", "Necromancy", "Transmutat", "Universal"],
  thingid: ["mNatural", "wUnarmed", "fClothCold", "xClimb", "xFly", "xSwim", "xBurrow"],
  wCategory: ["Melee", "Range"],
  wFtrGroup: [
    "Axes", "Bows", "Close", "Crossbows", "Double", "Firearms", "Flails", "Hammers", "BladeHeavy", "BladeLight",
    "Monk", "PoleArms", "Spears", "Thrown",
  ],
  wType: ["S", "B", "P"],
};
const supported = new Set(Object.entries(native).flatMap(([group, names]) => names.map(name => group + "." + name)));

export function declaredTags(things: Iterable<Element>) {
  const names = new Set<string>();
  for (const thing of things) {
    const id = thing.attributes.id;
    if (id) {
      names.add("thingid." + id);
      names.add("DescInfo." + id);
      if (thing.attributes.compset === "Feat") names.add("HasFeat." + id);
    }
    for (const tag of thing.all("tag")) if (tag.attr("group") === "Custom") names.add("Custom." + tag.attr("tag"));
  }
  return [...names];
}

export type TagUse = (name: string) => string;
export function checkTag(name: string, known: readonly string[] = []) {
  if (supported.has(name) || known.includes(name)) return;
  if (name.endsWith(".?")) {
    const group = name.slice(0, -2);
    if (Object.hasOwn(native, group) || known.some(t => t.startsWith(group + "."))) return;
  }
  throw Error("Unknown simulation tag: " + name);
}

// Spell metadata is concrete. Wildcards only make sense in a query.
export function checkSpellTags(tags: readonly string[]) {
  for (const tag of tags) if (/^s(range|duration)(\.|$)/i.test(tag) && !supported.has(tag) && !/^sRange\.\d+$/.test(tag))
    throw Error("Unknown spell tag: " + tag);
}
