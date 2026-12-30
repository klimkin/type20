import { protection, type Equipment } from "./equipment";
import type { Definition, RulePackage } from "./catalog";
import { hero, required, type Decision, type Fields, type Options, type Menus, type PickState } from "./expressions";
import { chronological, point, program } from "./schedule";

// Base numbers exclude the modifiers calculated here.
export const attributes = ["aSTR", "aDEX", "aCON", "aINT", "aWIS", "aCHA"] as const;
type Attribute = typeof attributes[number];
const saves = { svFort: "aCON", svRef: "aDEX", svWill: "aWIS" } as const;
type Skill = { base: number; ability?: Attribute; knowledge?: boolean; ranks?: number; ranksUnresolved?: boolean; trainedOnly?: boolean };
type Weapon = {
  attack: number;
  damage: number;
  attackAbility: Attribute | null;
  damageAbility: Attribute | null;
  tags?: string[];
};
export type Character = Pick<Options, "races" | "creatureTypes" | "classes"> & {
  knownTags?: readonly string[];
  scores?: Partial<Record<Attribute, number>>;
  saves?: Partial<Record<keyof typeof saves, number>>;
  skills?: Record<string, Skill>;
  weapons?: Record<string, Weapon>;
  equipment?: Equipment;
  uncannyDodge?: boolean;
  sneakAttack?: number;
  level?: number;
  bab?: number;
  initiative?: number;
  initiativeFeature?: { id:string; amount:number };
  speed?: number;
  concentration?: number;
  casterLevels?: Readonly<Record<string,number>>;
  weaponTraining?: Readonly<Record<string, number>>;
  weaponMastery?: string;
  proficiencies?: readonly string[];
};
export type Entry = {
  id: string;
  permanentFromLevel?: number;
  instance?: string;
  fields?: Fields;
  tags?: string[];
  parent?: string;
  menus?: string[];
};

// Combine overlapping sources by type, including bonuses inherited from a
// group. A typed penalty has its own field and competes with other penalties.
export function combine(field: string, previous: number, next: number) {
  if (field === "ModCirc") return previous + next;
  return field.startsWith("Pen") ? Math.min(previous, next) : Math.max(previous, next);
}

export function stacked(...sources: (Record<string, number> | undefined)[]) {
  const combined = new Map<string, number>();
  for (const source of sources) {
    if (!source) continue;
    for (const [key, n] of Object.entries(source)) {
      combined.set(key, combine(key, combined.get(key) ?? 0, n));
    }
  }
  return [...combined.values()].reduce((sum, n) => sum + n, 0);
}

export type Source = { id: string; instance: string; name: string; timing: string };
export type Change = Source & { field: string; target: string; amount: number; conditions?: Decision[] };

export type Contribution = Change & { applied: number; suppressedBy?: string; reason?: string };
export const cmdBonusFields = ["ModCirc","tACDeflect","BonInsight","BonLuck","BonMorale","BonProfane","BonSacred"];

export function explain(changes: Change[], fields: string[]): Contribution[] {
  const bucket = (source: Change) =>
    (["mNatural","tACDodge"].includes(source.target) ? source.target : "") + ":" + source.field;
  const competing = new Map<string, Change>();
  const sources = changes.filter(change => fields.includes(change.target));
  for (const source of sources) {
    const { field, amount } = source;
    if (["Bonus", "Penalty", "ModCirc"].includes(field)) continue;
    const previous = competing.get(bucket(source));
    if (combine(field, previous?.amount ?? 0, amount) === amount &&
        (!previous || amount !== previous.amount || source.instance < previous.instance))
      competing.set(bucket(source), source);
  }
  return sources.map(source => {
    const winner = competing.get(bucket(source));
    if (!winner || winner === source) return { ...source, applied: source.amount };
    return { ...source, applied: 0, suppressedBy: winner.instance,
      reason: `${source.field} does not stack. ${winner.name} supplies ${winner.amount}.` };
  }).sort((a, b) => a.instance < b.instance ? -1 : a.instance > b.instance ? 1 : 0);
}

export class RuleFailure extends Error {
  constructor(readonly entry: Entry, cause: unknown, readonly targets: string[] = []) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

function native(base: Character, changes: Change[]) {
  let gear: ReturnType<typeof protection> | undefined;
  const h = hero();
  const skills = base.skills ?? {};
  const weapons = base.weapons ?? {};
  const scores: Record<string, number> = {};
  const modifiers: Record<string, number> = {};
  const totals: Record<string, number> = {};
  const attacks: Record<string, { attack: number; damage: number }> = {};
  const local: Record<string, { attack: number; damage: number }> = Object.create(null);
  const picks = new Map<string, PickState>();
  const components = new Map<Fields, string>();
  const options: Options = { components, hero: h, scores, modifiers, notes: [], knownTags: base.knownTags ?? [] };
  for (const [id,level] of Object.entries(base.casterLevels ?? {}))
    h.casters.push({ fields: { id, cOverSplRs: level }, tags: [] });
  for (const key of [...attributes, ...Object.keys(saves), ...Object.keys(skills),
    "AllSkills", "AllKnow", "svAll", "Attack", "Damage", "Initiative", "tACDodge", "ArmorClass", "mNatural", "Speed", "tSpeed", "tConcCheck"])
    h.sheet[key] = 0;
  if (base.initiativeFeature) {
    const { id,amount } = base.initiativeFeature;
    h.sheet.Initiative = amount;
    changes.push({ id,instance:"feature/" + id,name:id,timing:"Class",field:"Bonus",target:"Initiative",amount });
  }
  for (const id of Object.keys(skills)) {
    // A chosen pick and a fixed skill point at the same field.
    const fields: Fields = {
      id,
      get Bonus() { return h.sheet[id]!; },
      set Bonus(n: number) { h.sheet[id] = n; },
      get skTotal() { return required(totals[id], id + " total"); },
    };
    components.set(fields, "Skill");
    const pick = { fields, tags: skills[id]!.knowledge ? ["Helper.SkCatKnow"] : [] };
    picks.set(id, pick);
    h.skills.push(pick);
  }
  for (const [id, weapon] of Object.entries(weapons)) {
    const pick = { fields: { id, Bonus: 0, livename: id, DescAppend: "" }, tags: [...weapon.tags ?? []] };
    // A fixed reference and a menu choice address the same weapon.
    Object.defineProperty(h.sheet, id, {
      get: () => pick.fields.Bonus, set: (value: number) => { pick.fields.Bonus = value; },
    });
    components.set(pick.fields, "Weapon");
    picks.set(id, pick);
    h.weapons.push(pick);
    local[id] = { attack: 0, damage: 0 };
    attacks[id] = { attack: weapon.attack, damage: weapon.damage };
  }
  h.sheet.tSpeed = base.speed ?? 30;
  const supported = new Set([...Object.keys(h.sheet), ...picks.keys()]);
  const additive = (id: string) => h.sheet[id]! + (h.penalties[id] ?? 0);
  const delta = (id: string) => additive(id) + stacked(h.bonuses[id]);
  function distribute(id: string, initial: number, ...groups: string[]) {
    for (const group of groups) h.sheet[id]! += additive(group);
    totals[id] = initial + additive(id) + stacked(h.bonuses[id], ...groups.map(group => h.bonuses[group]));
  }
  const inherited = { Attack: [] as Change[], Damage: [] as Change[] };
  function inherit(key: "attack" | "damage") {
    const global = key === "attack" ? "Attack" : "Damage";
    // Capture contributions together with the value. Later writes can
    // affect the sheet without reaching this roll on a specific weapon.
    totals[global] = delta(global);
    inherited[global] = changes.filter(c => c.target === global || Object.hasOwn(local,c.target));
    for (const { fields } of h.weapons) {
      const id = String(fields.id);
      const ability = weapons[id]![`${key}Ability`];
      const modifier = ability === null ? 0 : required(modifiers[ability], id + " " + key + " ability");
      local[id]![key] = Number(fields.Bonus) + stacked(h.bonuses[id], h.bonuses[global]) - stacked(h.bonuses[global]);
      attacks[id]![key] += modifier + local[id]![key] + totals[global];
    }
  }
  let natural = 0;
  function checkTargets() {
    for (const key of [...Object.keys(h.sheet), ...Object.keys(h.penalties), ...Object.keys(h.bonuses)])
      if (!supported.has(key)) throw Error("Unsupported Pathfinder target: " + key);
  }
  function finish() {
    checkTargets();
    if (base.equipment) gear = protection(base, base.equipment, h, changes, scores, modifiers);
    for (const [key, attribute] of Object.entries(saves))
      distribute(key, (base.saves?.[key as keyof typeof saves] ?? 0) + modifiers[attribute]!, "svAll");
    for (const [key, skill] of Object.entries(skills)) {
      const value = skill.base + (skill.ranks ?? 0) + (skill.ability ? modifiers[skill.ability]! : 0);
      distribute(key, value, "AllSkills", ...skill.knowledge ? ["AllKnow"] : []);
    }
    const dex = modifiers.aDEX! + (gear?.lost ?? 0);
    const common = 10 + delta("ArmorClass");
    totals.ac = common + dex + natural + delta("tACDodge");
    const armor = h.bonuses.ArmorClass;
    totals.touch = common - (armor?.tACArmor ?? 0) - (armor?.tACShield ?? 0) + dex + delta("tACDodge");
    totals.flatFooted = base.uncannyDodge ? totals.ac : common + Math.min(0, dex) + natural;
    totals.speed = h.sheet.tSpeed! + delta("Speed");
    totals.Initiative = (base.initiative ?? 0) + modifiers.aDEX! + delta("Initiative") + (gear?.initiativePenalty ?? 0);
    if (gear && base.bab !== undefined && base.scores?.aSTR !== undefined) {
      totals.cmb = base.bab + modifiers.aSTR! - gear.sizeBonus + delta("Attack") - gear.sizeBonus;
      const defenses = Object.entries(armor ?? {}).reduce((sum,[type,n]) =>
        cmdBonusFields.includes(type) || n < 0 ? sum + n : sum, 0);
      totals.cmd = 10 + base.bab + modifiers.aSTR! + modifiers.aDEX! - gear.sizeBonus + defenses
        + delta("tACDodge") + changes.filter(c => c.target === "ArmorClass" && c.field === "Bonus"
          && c.instance !== "size" && c.amount < 0).reduce((sum,c) => sum + c.amount, 0);
    }
    if (gear) {
      totals.Attack! += gear.attackPenalty + gear.sizeBonus;
      inherited.Attack.push(...changes.filter(c => (c.target === "Attack" || c.target === "weaponAttack") && c.timing === "Equipment"));
      for (const weapon of Object.values(attacks)) weapon.attack += gear.attackPenalty + gear.sizeBonus;
    }
    totals.concentration = (base.concentration ?? 0) + delta("tConcCheck");
    options.checkTotal = (id, field) => {
      const checks = field === "svTotal" ? saves : skills;
      return Object.hasOwn(checks, id) ? totals[id] : undefined;
    };
  }
  // These are observation boundaries, independent of the compiler's schedule.
  // Do not expose finalized values to earlier scripts, even as zero.
  const at = (phase: string, priority: number, run: () => void) => ({ ...point(phase, priority), run });
  const events = [
    // The live trial first observed both predicates at this point.
    at("First", 20000, () => {
      if (base.races) options.races = base.races;
      if (base.creatureTypes) options.creatureTypes = base.creatureTypes;
    }),
    at("PostLevel", 7500, () => {
      if (base.level !== undefined) options.level = base.level;
      if (base.classes) options.classes = base.classes;
      if (base.bab !== undefined) options.bab = base.bab;
    }),
    at("Attr", 100002, () => {
      for (const id of attributes) {
        scores[id] = (base.scores?.[id] ?? 10) + delta(id);
        modifiers[id] = Math.floor((scores[id]! - 10) / 2);
      }
    }),
    at("PostAttr", 5000, () => { natural = delta("mNatural"); }),
    at("PostAttr", 11000, () => {
      options.ranks = Object.fromEntries(Object.entries(skills).filter(([,skill]) => !skill.ranksUnresolved)
        .map(([id, skill]) => [id, skill.ranks ?? 0]));
    }),
    at("PostAttr", 15000, () => inherit("damage")),
    at("PostAttr", 21000, () => inherit("attack")),
    at("Render", -1, finish),
  ];
  return { h, options, components, scores, modifiers, totals, attacks, local, inherited, picks, events, checkTargets, gear: () => gear };
}

// Decode only the records under test. Reuse parsed scripts across trials,
// never the mutable picks or the hero. Parents and children share one timeline.
export function evaluator(catalog: RulePackage, explain = false) {
  if (catalog.version !== 2) throw Error("Unsupported simulator package version");
  const records = new Map<string, Definition>();
  const programs = new Map<string, ReturnType<typeof program>>();
  for (const rule of catalog.definitions) {
    if (records.has(rule.id)) throw Error("Duplicate simulation record: " + rule.id);
    records.set(rule.id, rule);
  }
  const procedures = catalog.procedures.map(entries => new Map(entries));
  return (base: Character, ...entries: Entry[]) => {
    const changes: Change[] = [];
    const abilityReads = new Map<Entry, Set<string>>();
    const conditions: (Source & Decision)[] = [];
    const titles: { checks: Set<string>; reads: Set<Fields>; writes: Set<Fields> }[] = [];
    const { h, options, components, scores, modifiers, totals, attacks, local, inherited, picks, events, checkTargets, gear } =
      native(base, changes);
    const instances: Record<string, Fields> = Object.create(null);
    const selections: Record<string, Menus> = Object.create(null);
    const pick = (id: string) => required(picks.get(id), "pick " + id);
    function install(entry: Entry) {
      const { id } = entry;
      const key = entry.instance ?? id;
      const thing = required(records.get(id), "record " + id);
      if (Object.hasOwn(instances, key)) throw Error("Duplicate simulation entry: " + key);
      if (thing.error) throw Error(thing.error);
      const { name, component } = thing;
      const fields: Fields = { name, thingname: name };
      components.set(fields, component);
      if (component === "InPlay") fields.pIsOn = 1;
      if (["Feat", "Ability", "ClSpecial", "CustomSpec", "RaceSpec", "Wondrous", "ItemPower", "Gear"].includes(component))
        fields.abilActive = 0;
      if (component === "Gear" || component === "Wondrous") fields.gIsEquip = 0;
      Object.assign(fields, thing.defaults, entry.fields);
      if (component === "InPlay" && fields.pMinimum !== undefined && fields.pMinimum === fields.pMaximum)
        fields.pAdjust ??= fields.pMinimum;
      instances[key] = fields;
      // Classic resolves both IDs to one pick. Schedule its scripts only once.
      for (const alias of new Set([id, String(fields.id)])) {
        if (component === "Feat") h.feats.add(alias);
        if (["Feat", "Ability", "RaceSpec"].includes(component))
          h.abilities[alias] = fields;
      }
      const tags = [...thing.tags ?? [], ...entry.tags ?? []];
      const tracker: Options = {};
      if (thing.children) {
        const children: Record<string, Fields> = {};
        const childTags = new Map<string,string[]>();
        for (const child of thing.children) {
          const row = required(records.get(child), "counter " + child);
          const initial = row.component === "Tracker" ? { trkUser: 0, trkMax: 0 } : { pMode: 0, abUserVal: 0 };
          children[child] = { ...initial, ...row.defaults };
          childTags.set(child, [...row.tags]);
          components.set(children[child]!, row.component);
        }
        Object.assign(tracker, { children, childTags, catalog: [], loading: true });
        Object.assign(fields, { pMode: 0, abUserVal: 0, pDuration: "", Notes: "" }, entry.fields);
      }
      if (component === "Gear" || component === "Wondrous")
        h.equipment.push({ fields, tags });
      const adjustment = component === "InPlay";
      if (entry.menus && entry.menus.length > 2) throw Error("Too many menu choices for " + id);
      const [first, second] = entry.menus ?? [];
      const chosen = adjustment && first ? pick(first) : undefined;
      const menus: Record<string, Fields> = {};
      const menuTags: Record<string, string[]> = {};
      const bind = (slot: string, id: string) => {
        const selected = pick(id);
        menus[slot] = selected.fields;
        menuTags[slot] = selected.tags;
      };
      if (!adjustment && first) bind("usrChosen1", first);
      if (second) bind(adjustment ? "pChosen2" : "usrChosen2", second);
      selections[key] = { menus, menuTags, ...(chosen && { chosen }) };
      const checks = new Set<string>(), reads = new Set<Fields>(), writes = new Set<Fields>();
      if (explain) titles.push({ checks, reads, writes });
      if (!programs.has(id)) programs.set(id, program(thing.events, procedures[thing.document]!, component, catalog.tags));
      for (const job of programs.get(id)!) events.push({ ...job, run() {
        const source = { id, instance: key, name, timing: job.label };
        const path: Decision[] = [];
        const decisions = { path, report(decision: Decision) {
          conditions.push({ ...source, ...decision });
          path.push(decision);
        } };
        const bonuses: Change[] = [];
        const onBonus: NonNullable<Options["onBonus"]> = bonus =>
          bonuses.push({ ...source, ...bonus, ...(path.length && { conditions:[...path] }) });
        const missing = new Set<string>();
        const start = changes.length;
        const onAbility = (attribute: string) => {
          const reads = abilityReads.get(entry) ?? new Set<string>();
          reads.add(attribute);
          abilityReads.set(entry,reads);
          if (!Object.hasOwn(base.scores ?? {}, attribute)) missing.add(attribute);
        };
        const onWrite = (owner: Fields, field: string, amount: number) => {
          if (!amount && !missing.size) return;
          const before = changes.length;
          if (field === "cOverSplRs" && h.casters.some(pick => pick.fields === owner)) {
            changes.push({ ...source, field: "Bonus", target: "resistance:" + owner.id, amount });
          } else if (owner === h.sheet || owner === h.penalties) {
            changes.push({ ...source, field: owner === h.sheet ? "Bonus" : "Penalty", target: field, amount });
          } else if (field === "ModCirc") {
            const target = Object.keys(h.bonuses).find(id => h.bonuses[id] === owner);
            if (target) changes.push({ ...source, field, target, amount });
          } else if (field === "Bonus" && components.has(owner)) {
            changes.push({ ...source, field, target: String(owner.id), amount });
          }
          if (path.length && changes.length > before) changes[before]!.conditions = [...path];
        };
        try {
          job.evaluate(fields, {
            ...options, ...tracker, tags, ...selections[key],
            ...(explain && { decisions, onBonus, onWrite, onAbility,
              onTitleCheck: id => checks.add(id), onTitleCopy: owner => reads.add(owner), onTitleTarget: owner => writes.add(owner) }),
            ...(entry.parent && { parent: required(instances[entry.parent], entry.parent),
              parentComponent: components.get(instances[entry.parent]!)!, parentMenus: required(selections[entry.parent], entry.parent) }),
          });
          if (explain) checkTargets();
          for (const bonus of bonuses) changes.push(bonus);
          if (missing.size) throw Error("Missing ability: " + [...missing].join(", "));
        } catch (error) {
          throw new RuleFailure(entry, error, changes.slice(start).map(change => change.target));
        }
      } });
    }
    for (const entry of entries) {
      try { install(entry); }
      catch (error) { throw new RuleFailure(entry, error); }
    }
    for (const event of events.sort(chronological)) event.run();
    for (const { fields } of h.casters) totals["resistance:" + fields.id] = Number(fields.cOverSplRs);
    // One policy per rule instance, across all its scripts. A copied
    // title inherits the source's checks, including across cyclic copies.
    const checkReads = new Map<Fields, Set<string>>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const { checks, reads, writes } of titles) {
        for (const owner of reads) for (const id of checkReads.get(owner) ?? []) checks.add(id);
        for (const owner of writes) {
          const ids = checkReads.get(owner) ?? new Set<string>();
          for (const id of checks) if (!ids.has(id)) {
            ids.add(id);
            changed = true;
          }
          checkReads.set(owner, ids);
        }
      }
    }
    return { gear: gear(), local, inherited, changes, conditions, checkReads, abilityReads, hero: h, scores, modifiers, totals, weapons: attacks, entries: instances, notes: options.notes! };
  };
}
