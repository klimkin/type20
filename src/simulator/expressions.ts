import type { TagUse } from "./tags";

// Evaluate the emitted subset as typed operations, without executing source text.
export type Value = number | string;
export type Fields = Record<string, Value>;
export type PickState = { fields: Fields; tags: string[] };
export type Hero = {
  tags: string[];
  sheet: Record<string, number>;
  penalties: Record<string, number>;
  bonuses: Record<string, Record<string, number>>;
  weapons: PickState[];
  equipment: PickState[];
  classAbilities: PickState[];
  abilities: Record<string, Fields>;
  feats: Set<string>;
  armor: PickState[];
  casters: PickState[];
  maneuvers: PickState[];
  skills: PickState[];
  reductions: Record<string, number>;
  races: PickState[];
  spells: PickState[];
};
export function hero(): Hero {
  return { tags: [], sheet: {}, penalties: {}, bonuses: {}, weapons: [], equipment: [], classAbilities: [], abilities: {}, feats: new Set(), armor: [], casters: [], maneuvers: [], skills: [], reductions: {}, races: [], spells: [] };
}
export type Menus = {
  chosen?: PickState;
  menus?: Record<string, Fields>;
  menuTags?: Record<string, string[]>;
};
export type Decision = { expression: string; kind: "branch" | "stop" | "while"; result: boolean };
export type Options = Menus & {
  decisions?: { path: Decision[]; report: (decision: Decision) => void };
  onBonus?: (bonus: { field: string; target: string; amount: number }) => void;
  component?: string;
  parentComponent?: string;
  components?: ReadonlyMap<Fields, string>;
  parentMenus?: Menus;
  modifiers?: Record<string, number>;
  scores?: Record<string, number>;
  checkTotal?: (id: string, field: string) => number | undefined;
  level?: number;
  classLevel?: number;
  classes?: Readonly<Record<string, number>>;
  races?: readonly string[];
  creatureTypes?: readonly string[];
  bab?: number;
  ranks?: Record<string, number>;
  minions?: Record<string, string[]>;
  minionPicks?: Record<string, readonly string[]>;
  minionChildren?: Record<string, Record<string, PickState>>;
  parent?: Fields;
  carrier?: Fields;
  carrierTags?: readonly string[];
  siblings?: readonly PickState[];
  anchor?: Fields;
  master?: PickState;
  definitions?: Record<string, PickState>;
  tagNames?: Record<string, string>;
  bootstraps?: Record<string, PickState[]>;
  children?: Record<string, Fields>;
  childTags?: ReadonlyMap<string, string[]>;
  tags?: string[];
  knownTags?: readonly string[];
  hero?: Hero;
  skills?: Record<string, Fields>;
  catalog?: PickState[];
  onVisit?: () => void;
  random?: (limit: number) => number;
  loading?: boolean;
  trace?: string[];
  bonuses?: { field: string; target: string; amount: number }[];
  onAbility?: (id: string) => void;
  onTitleCheck?: (id: string) => void;
  onTitleCopy?: (owner: Fields) => void;
  onTitleTarget?: (owner: Fields) => void;
  onWrite?: (owner: Fields, field: string, delta: number) => void;
  notes?: { target: string; text: string; source: string }[];
  extraDamage?: { target: string; text: string; type: string }[];
  ui?: Fields;
};
export type Frame = Options & {
  self: Fields;
  locals: Fields;
  procedureLocals: Map<string, Fields>;
  timing: string;
  tags: string[];
  hero: Hero;
  item?: PickState;
  focus?: string | PickState;
};
export type Expression = (frame: Frame) => Value;
type Slot = (frame: Frame) => Fields;

export function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw Error("Missing simulation input: " + name);
  return value;
}

export function selected(frame: Frame, token: string, field: string): PickState | undefined {
  const root = token.startsWith("root.");
  checkOwner(frame, root ? required(frame.parent, token) : frame.self, field);
  const owner = root ? frame.parentMenus : frame;
  if (field === "pChosen") return owner?.chosen;
  const fields = owner?.menus?.[field];
  if (fields) return { fields, tags: owner.menuTags?.[field] ?? [] };
}

// These built-in targets exist even in a minimal script fixture. Other
// picks must be supplied by the character or the test that installed them.
const builtin = new Set([
  "svAll", "svFort", "svRef", "svWill", "AllKnow", "AllSkills", "Attack", "Damage", "Initiative",
  "Maneuver", "ArmorClass", "mNatural", "Speed", "xChannel", "aSTR", "aDEX", "aCON", "aINT", "aWIS", "aCHA",
  "skBluff", "skClimb", "skDisguise", "skFly", "skHandleAn", "skPercep", "skSenseMot", "skStealth", "skSurvival", "skSwim",
]);
const heroFields = new Set(["tSize", "tReach", "tHitDice", "tConcCheck"]);
const movement = new Set(["xClimb", "xSwim", "xFly", "xBurrow"]);
const nonPicks = new Set([...heroFields, ...movement, "tSpeed", "tACDodge"]);
function checkTarget(f: Frame, id: string) {
  if (nonPicks.has(id) || (!builtin.has(id) && !Object.hasOwn(f.hero.sheet, id) && !Object.hasOwn(f.hero.abilities, id) && !f.hero.maneuvers.some(p => p.fields.id === id)))
    throw Error("Unknown simulation target: " + id);
  return id;
}

// Sparse fields belong to particular component sets. Keep this independent
// of the compiler so a bad field emitted by a builder cannot authorize itself.
const nativeFields = new Map<string, ReadonlySet<string>>();
function fieldsOn(components: string[], ...names: string[]) {
  const owners = new Set(components);
  for (const name of names) nativeFields.set(name, owners);
}
const abilities = ["Ability", "RaceSpec", "ClSpecial", "CustomSpec", "Feat", "InPlay", "Wondrous", "ItemPower", "Gear"];
const equipment = ["Gear", "Wondrous", "Weapon", "Armor"];
fieldsOn(["InPlay"], "pChosen", "pChosen2", "pAdjust", "pCandExpr", "pCandExpr2", "pDuration", "pIsOn", "pMode", "pModeTable",
  "pSource", "pUsePicks", "pUsePicks2");
fieldsOn(abilities, "abDuration", "abImprove", "abSumm", "abText", "abText2", "abText3", "abUserVal", "abValue",
  "abValue2", "abValue3", "abValue5", "abilActive", "abilAct2", "actName", "actUser",
  "usrChosen1", "usrChosen2", "usrChosen3", "usrChosen4", "usrCandid1", "usrCandid2", "usrCandid3", "usrCandid4", "usrIndex");
fieldsOn(["Tracker", ...abilities.filter(name => name !== "InPlay")], "trkMax", "trkUsed", "trkUser");
fieldsOn(equipment, "gCost", "gIsEquip", "gSizeMod", "gWeight");
fieldsOn(["Wondrous", "ItemPower"], "iCL");
fieldsOn(["Wondrous"], "gInnaSkl1", "gInnaSkl2", "gInnaSkl3");
fieldsOn(["Weapon"], "wFixRanDam", "wSizeMod");
fieldsOn(["Skill"], "skItem");
fieldsOn(["CustomSpec"], "xTotalLev");
fieldsOn(["Weapon", "Armor", "Skill", "Attribute", "Save"], "Bonus", "Penalty");
const commonFields = new Set(["DescAppend", "CustDesc", "Notes", "livename", "shortname"]);

function componentOf(f: Frame, fields: Fields) {
  if (fields === f.self && f.component) return f.component;
  if (fields === f.parent && f.parentComponent) return f.parentComponent;
  const known = f.components?.get(fields);
  if (known) return known;
  if (f.hero.weapons.some(p => p.fields === fields)) return "Weapon";
  if (f.hero.armor.some(p => p.fields === fields)) return "Armor";
  if (f.hero.classAbilities.some(p => p.fields === fields)) return "ClSpecial";
  if (f.hero.equipment.some(p => p.fields === fields)) return "Gear";
  if (f.skills && Object.values(f.skills).includes(fields)) return "Skill";
}

function checkOwner(frame: Frame, fields: Fields, id: string) {
  const owners = nativeFields.get(id);
  if (!owners) return false;
  const component = componentOf(frame, fields);
  if (!component) return false;
  if (!owners.has(component)) throw Error("Unknown simulation field[" + id + "] on " + component);
  return true;
}

function recordField(owner: Slot, id: string, index?: string): [Slot, string] {
  const key = index === undefined ? id : id + "[" + index + "]";
  if (commonFields.has(id)) return [owner, key];
  return [f => {
    const fields = owner(f);
    if (!checkOwner(f, fields, id) && !Object.hasOwn(fields, key))
      throw Error("Unknown simulation field[" + key + "]");
    return fields;
  }, key];
}

// A fixed pick, a menu and a loop can all refer to the same modifier field.
export function modifierTarget(owner: string): (f: Frame) => string {
  const child = /^hero\.child\[(\w+)\]$/.exec(owner);
  if (child) return f => checkTarget(f, child[1]!);
  if (owner === "focus") return f => String(required(typeof f.focus === "object" ? f.focus.fields.id : undefined, owner));
  if (owner === "eachpick") return f => String(required(f.item?.fields.id, owner));
  const menu = /^(?:root\.)?field\[(pChosen2?|usrChosen[1234])\]\.chosen$/.exec(owner);
  if (menu) return f => String(required(selected(f, owner, menu[1]!)?.fields.id, owner));
  throw Error("Unknown modifier target " + owner);
}

export function location(token: string): [Slot, string] {
  const anchor = /^anchor\.field\[(\w+)\]\.value$/.exec(token);
  if (anchor) return recordField(f => required(f.anchor, token), anchor[1]!);
  const definition = /^state\.thing\[(\w+)\]\.field\[(\w+)\]\.text$/.exec(token);
  if (definition) return recordField(f => required(f.definitions?.[definition[1]!], token).fields, definition[2]!);
  const circumstance = /^(.+)\.field\[ModCirc\]\.value$/.exec(token);
  if (circumstance) {
    const id = modifierTarget(circumstance[1]!);
    return [f => f.hero.bonuses[id(f)] ??= {}, "ModCirc"];
  }
  if (/^hero\.child(?:found)?\[ArmorClass\]\.field\[tACDodge\]\.value$/.test(token)) return [f => f.hero.sheet, "tACDodge"];
  const skill = /^field\[(gInnaSkl[123])\]\.chosen\.field\[(\w+)\]\.(?:text|value)$/.exec(token);
  if (skill) return recordField(f => {
    checkOwner(f, f.self, skill[1]!);
    return required(f.skills?.[skill[1]!], token);
  }, skill[2]!);
  let match = /^(?:(root|parent|eachpick|eachthing|focus|(?:root\.)?field\[(pChosen2?|usrChosen[1234])\]\.chosen)\.)?field\[(\w+)\]\.(?:text|value|array(?:text|value)\[(\d+)\])$/.exec(token);
  if (match) {
    const [,owner,menu,id,index] = match;
    if (menu) return recordField(f => required(selected(f, token, menu), token).fields, id!, index);
    switch (owner) {
      case "root": return recordField(f => required(f.parent, token), id!, index);
      case "parent": return recordField(f => required(f.carrier, token), id!, index);
      case "focus": return recordField(f => {
        if (!f.focus || typeof f.focus === "string") throw Error("Missing pick focus: " + token);
        return f.focus.fields;
      }, id!, index);
      case "eachpick": case "eachthing": return recordField(f => required(f.item, token).fields, id!, index);
      default: return recordField(f => f.self, id!, index);
    }
  }
  if (token === "hero.child[Maneuver].field[tManSize].value") return [f => f.hero.sheet, "tManSize"];
  if (token === "@text") return [f => f.self, "output"];
  const value2 = /^#value2\[(\w+)\]$/.exec(token);
  if (value2) return [f => required(f.hero.abilities[value2[1]!], token), "abValue2"];
  if ((match = /^#skill(?:bonus|innate)\[(sk\w+|AllSkills|AllKnow)\]$/.exec(token)))
    return [f => { checkTarget(f, match![1]!); return f.hero.sheet; }, match[1]!];
  if (token === "#dc[xChannel]") return [f => f.hero.sheet, "xChannel"];
  const difficulty = /^#dc\[(\w+)\]$/.exec(token);
  if (difficulty) return [f => required(f.hero.abilities[difficulty[1]!], token), "abDC"];
  if ((match = /^portal\[(\w+)\]\.(visible|left|top|width|height)$/.exec(token)))
    return [f => required(f.ui, token), match[1] + "_" + match[2]];
  if ((match = /^(?:root\.)?gizmo\.child\[(\w+)\]\.field\[(\w+)\]\.(?:value|text)$/.exec(token))) {
    const [,child,key] = match;
    return recordField(f => required(f.children?.[child!], token), key!);
  }
  if ((match = /^hero\.child\[(\w+)\]\.field\[(abValue2|abilActive|abilAct2)\]\.value$/.exec(token))
    || (match = /^hero\.child\[(\w+)\]\.field\[(abImprove)\]\.value$/.exec(token))
    || (match = /^hero\.child\[(\w+)\]\.field\[(DescAppend|livename)\]\.text$/.exec(token))) {
    const [,child,key] = match;
    return [f => required(f.hero.abilities[child!], token), key!];
  }
  if ((match = /^hero\.child\[(\w+)\]\.field\[(Bonus|tDamBonus|abDC|Penalty|tSpeed)\]\.value$/.exec(token))) {
    const [,child,key] = match;
    // A form sets base speed independently of a bonus to movement.
    if (key === "tSpeed" && child === "Speed") return [f => f.hero.sheet, "tSpeed"];
    const field = child === "Damage" ? "tDamBonus" : child === "xChannel" ? "abDC" : "Bonus";
    if (key !== "Penalty" && key !== field) throw Error("Unsupported target field: " + token);
    return [f => {
      checkTarget(f, child!);
      return key === "Penalty" ? f.hero.penalties : f.hero.sheet;
    }, child!];
  }
  if ((match = /^(?:herofield\[(\w+)\]\.value|#value\[(\w+)\])$/.exec(token))) {
    const key = (match[1] ?? match[2])!;
    // A slot in the flattened sheet does not imply that every access
    // path exists. #value reads an ability's abValue, never a pick bonus.
    if (match[2] && !movement.has(key)) return [f => {
      const ability = f.hero.abilities[key];
      if (!ability || !Object.hasOwn(ability, "abValue")) throw Error("Unknown simulation target: " + token);
      return ability;
    }, "abValue"];
    if (match[1] && !heroFields.has(key)) throw Error("Unknown simulation target: " + token);
    return [f => f.hero.sheet, key];
  }
  if (/^[a-z]\w*$/i.test(token)) {
    return [f => {
      if (f.timing === "Position" && (token === "width" || token === "height")) return required(f.ui,token);
      if (!Object.hasOwn(f.locals, token)) throw Error("Undeclared simulation variable: " + token);
      return f.locals;
    }, token];
  }
  throw Error("Unknown target " + token);
}

function reference(token: string, use: TagUse): Expression {
  const definitionTags = /^state\.thing\[(\w+)\]\.tagids\[(\w+)\.\?,"([^"]*)"\]$/.exec(token);
  if (definitionTags) {
    use(definitionTags[2] + ".?");
    return f => required(f.definitions?.[definitionTags[1]!], token).tags
      .filter(tag => tag.startsWith(definitionTags[2] + ".")).join(definitionTags[3]);
  }
  const tagNames = /^tagnames\[(\w+)\.\?,"([^"]*)"\]$/.exec(token);
  if (tagNames) {
    use(tagNames[1] + ".?");
    return f => f.tags.filter(tag => tag.startsWith(tagNames[1] + ".")).map(tag => required(f.tagNames?.[tag], tag + " name")).join(tagNames[2]);
  }
  const score = /^#(attrvalue|attrmod|attrbonus1)\[(a[A-Z]{3})\]$/.exec(token);
  if (score) return f => {
    f.onAbility?.(score[2]!);
    const values = score[1] === "attrvalue" ? f.scores : f.modifiers;
    const value = required(values?.[score[2]!], token);
    return score[1] === "attrbonus1" ? Math.max(1, value) : value;
  };
  if (token === "root.linkage[varies].field[cTotalLev].value") return f => required(f.classLevel, token);
  if (token === "hero.isminion") return f => Number(f.master !== undefined);
  if (token === "state.isfocus") return f => Number(f.focus !== undefined);
  if (token === "focus.field[cTotalLev].value") return f => {
    if (f.focus !== "$class") throw Error("Missing class focus");
    return required(f.classLevel, token);
  };
  if (token === "tagvalue[ClSpecWhen.?]" || token === "eachpick.tagvalue[Value.?]") return f => {
    const child = token.startsWith("eachpick.");
    const tags = child ? required(f.item,token).tags : f.tags;
    const group = child ? "Value." : "ClSpecWhen.";
    const tag = tags.find(t => t.startsWith(group));
    return tag ? Number(tag.slice(group.length)) : 0;
  };
  if (token === "#totallevelcount[]") return f => required(f.level, token);
  const levels = /^#levelcount\[(\w+)\]$/.exec(token);
  if (levels) return f => required(f.classes, token)[levels[1]!] ?? 0;
  if (token === "#BAB[]") return f => required(f.bab, token);
  const ranks = /^#skillranks\[(\w+)\]$/.exec(token);
  if (ranks) return f => required(f.ranks?.[ranks[1]!], token);
  const total = /^hero\.child\[(\w+)\]\.field\[(skTotal|svTotal)\]\.value$/.exec(token);
  if (total) return f => {
    f.onTitleCheck?.(total[1]!);
    return required(f.checkTotal?.(total[1]!, total[2]!), token);
  };
  if (token === "isroot") return f => Number(f.parent !== undefined && f.parent !== f.self);
  if (token === "state.isload") return f => Number(!!f.loading);
  if (token === "state.timing") return f => f.timing;
  if (token === "eachthing.idstring" || token === "eachpick.idstring") return f => required(f.item?.fields.id, token);
  const chosenTag = /^(?:root\.)?field\[(pChosen2?|usrChosen[1234])\]\.chosen\.tagis\[(\w+\.\w+)\]$/.exec(token);
  if (chosenTag) {
    const tag = use(chosenTag[2]!);
    return f => Number(!!selected(f, token, chosenTag[1]!)?.tags.includes(tag));
  }
  const chosenName = /^(?:root\.)?field\[(pChosen2?|usrChosen[1234])\]\.chosen\.livename$/.exec(token);
  if (chosenName) return f => {
    const fields = required(selected(f, token, chosenName[1]!)?.fields, token);
    f.onTitleCopy?.(fields);
    return required(fields.livename, token);
  };
  const focused = /^focus\.tagis\[(\w+\.\w+)\]$/.exec(token);
  if (focused) {
    const tag = use(focused[1]!);
    return f => {
      if (f.focus && typeof f.focus !== "string") return Number(f.focus.tags.includes(tag));
      return Number(required(f.menuTags?.[required(f.focus, token)], token).includes(tag));
    };
  }
  const skill = /^field\[(gInnaSkl[123])\]\.ischosen$/.exec(token);
  if (skill) return f => {
    checkOwner(f, f.self, skill[1]!);
    return Number(!!f.skills?.[skill[1]!]);
  };
  const selection = /^(?:root\.)?field\[(pChosen2?|usrChosen[1234])\]\.(ischosen|chosen.idstring)$/.exec(token);
  if (selection) return f => {
    const field = selection[1]!;
    const owner = token.startsWith("root.") ? required(f.parent, token) : f.self;
    const pick = selected(f, token, field);
    const id = owner[field] ?? pick?.fields.id;
    return selection[2] === "ischosen" ? Number(!!id) : required(id,token);
  };
  const bootstrap = /^field\[(pChosen2?)\]\.chosen\.isbootstrap\[(\w+)\]$/.exec(token);
  if (bootstrap) {
    use("thingid." + bootstrap[2]);
    return f => {
      const chosen = required(selected(f, token, bootstrap[1]!), token);
      const children = required(f.bootstraps?.[String(chosen.fields.id)], token);
      return Number(children.some(child => child.fields.id === bootstrap[2]));
    };
  }
  const race = /^#hasrace\[(\w+)\]$/.exec(token);
  if (race) return f => Number(required(f.races, token).includes(race[1]!));
  const type = /^#hastype\[(\w+)\]$/.exec(token);
  if (type) return f => Number(required(f.creatureTypes, token).includes(type[1]!));
  const feat = /^#hasfeat\[(\w+)\]$/.exec(token);
  if (feat) return f => Number(f.hero.feats.has(feat[1]!));
  const minionLive = /^hero\.minion\[(\w+)\]\.childlives\[(\w+)\]$/.exec(token);
  if (minionLive) return f => Number(required(f.minionPicks?.[minionLive[1]!], token).includes(minionLive[2]!));
  const live = /^hero\.childlives\[(\w+)\]$/.exec(token);
  if (live) return f => {
    const id = live[1]!;
    return Number(Object.hasOwn(f.hero.abilities, id) || f.hero.feats.has(id) ||
      Object.hasOwn(f.hero.sheet, id) || f.hero.equipment.some(pick => pick.fields.id === id));
  };
  const tag = /^(?:(hero|master|parent|eachpick|eachthing)\.)?(tagis|tagcount)\[(\w+\.\w+)\]$/.exec(token);
  if (tag) {
    const id = use(tag[3]!);
    return f => {
      const tags = tag[1] === "hero" ? f.hero.tags : tag[1] === "master" ? required(f.master, token).tags :
        tag[1] === "parent" ? required(f.carrierTags, token) : tag[1] ? required(f.item,token).tags : f.tags;
      return tag[2] === "tagis" ? Number(tags.includes(id)) : tags.filter(t => t === id).length;
    };
  }
  const [owner,key] = location(token);
  if (key === "livename") return f => {
    const fields = owner(f);
    f.onTitleCopy?.(fields);
    return required(fields[key],token);
  };
  if (key === "skTotal" || key === "svTotal") return f => {
    const fields = owner(f);
    if (typeof fields.id === "string") f.onTitleCheck?.(fields.id);
    return required(fields[key],token);
  };
  return f => required(owner(f)[key],token);
}

const operations: Record<string, (a: Value, b: Value) => Value> = {
  "=": (a,b) => Number(a === b), "<>": (a,b) => Number(a !== b),
  "<": (a,b) => Number(a < b), ">": (a,b) => Number(a > b),
  "<=": (a,b) => Number(a <= b), ">=": (a,b) => Number(a >= b),
  "&": (a,b) => String(a) + b, "+": (a,b) => Number(a) + Number(b),
  "-": (a,b) => Number(a) - Number(b), "*": (a,b) => Number(a) * Number(b),
  "/": (a,b) => Number(a) / Number(b),
};
const ranks: Record<string,number> = {
  "=":1, "<>":1, "<":1, ">":1, "<=":1, ">=":1, "&":2, "+":3, "-":3, "*":4, "/":4,
};
function call(name: string, args: Expression[]): Expression {
  const [a,b,c] = args;
  if (a && args.length === 1) switch (name) {
    case "length": return f => String(a(f)).length;
    case "asc": return f => String(a(f)).charCodeAt(0);
    case "chr": return f => String.fromCharCode(Number(a(f)));
    case "uppercase": return f => String(a(f)).toUpperCase();
    case "signed": return f => { const n = a(f); return Number(n) >= 0 ? "+" + n : String(n); };
    case "random": return f => required(f.random,"unexpected draw")(Number(a(f)));
  }
  if (a && b && args.length === 2) switch (name) {
    case "minimum": return f => Math.min(Number(a(f)),Number(b(f)));
    case "maximum": return f => Math.max(Number(a(f)),Number(b(f)));
    case "pos": return f => String(a(f)).indexOf(String(b(f)));
    case "compare": return f => { const x = a(f), y = b(f); return x === y ? 0 : x > y ? 1 : -1; };
    case "left": return f => String(a(f)).slice(0,Number(b(f)));
    case "right": return f => { const s = String(a(f)); return s.slice(s.length - Number(b(f))); };
  }
  if (a && b && c && args.length === 3 && name === "mid")
    return f => { const s = String(a(f)), start = Number(b(f)); return s.slice(start,start + Number(c(f))); };
  if (a && b && c && args.length === 3 && name === "round") return f => {
    if (b(f) !== 0 || c(f) !== -1) throw Error("Only integer rounding down is supported");
    return Math.floor(Number(a(f)));
  };
  throw Error("Unsupported function or arity: " + name);
}

export function expression(source: string, use: TagUse): Expression {
  const tokens = source.match(/"[^"]*"|[\w#@.]+(?:\[[^\]]*\][\w.]*)*|<>|<=|>=|\S/g) ?? [];
  let i = 0;
  function close() {
    if (tokens[i++] !== ")") throw Error("Expected ')' in " + source);
  }
  function atom(): Expression {
    const token = required(tokens[i++],source);
    if (token === '"') throw Error("Unterminated string in " + source);
    if (token.startsWith('"')) return () => token.slice(1,-1);
    if (/^\d+(?:\.\d+)?$/.test(token)) return () => Number(token);
    if (token === "-") { const arg = atom(); return f => -Number(arg(f)); }
    if (token === "(") { const inner = parse(); close(); return inner; }
    if (tokens[i] !== "(") return reference(token, use);
    i++;
    const args = [parse()];
    while (tokens[i] === ",") { i++; args.push(parse()); }
    close();
    return call(token,args);
  }
  function parse(min = 1): Expression {
    let result = atom();
    while (i < tokens.length && (ranks[tokens[i]!] ?? 0) >= min) {
      const op = tokens[i++]!;
      // Classic, December 28 comparison trial (docs/simulator.md).
      if (ranks[op] === 1 && tokens[i] === "(")
        throw Error("Error parsing right-side expression in relational comparison: " + source);
      // Classic treated the row number in "#" & 1 as a variable (docs/simulator.md).
      if (op === "&" && /^\d/.test(tokens[i] ?? ""))
        throw Error("Reference to undeclared variable: " + tokens[i]);
      const apply = operations[op]!, left = result, right = parse(ranks[op]! + 1);
      result = f => apply(left(f),right(f));
    }
    return result;
  }
  const result = parse();
  if (i !== tokens.length) throw Error("Unexpected token in " + source);
  return result;
}
