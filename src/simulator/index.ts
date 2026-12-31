import { checkSpellTags, hasSpellFact, spellVocabulary } from "./tags";
import { familiarStats, strike, type MasterStrike } from "./class-actions";
import { castingHands } from "./casting-actions";
export type { FamiliarBase, MasterStrike } from "./class-actions";
export { dismiss } from "./time";
import { tagFilter } from "./script";
import { resourcesFor } from "./resources";
export type { PoolRule } from "./resources";
export { deliver, type HeldCharge, type CastingInput, type Components, type ChannelArea } from "./casting-actions";
import { elapse, guidance, occupied, type Timeline, type Turn } from "./time";
import { casting, type Caster, type Cast, type SpellItem, type DeviceChecks } from "./magic";
export type { Book, Cast, Caster, Preparation, Powers, Spell, SpellItem, SpellList, Study, Tradition } from "./magic";
export { applyEffects, elapse, guidance, interrupt, type Cost, type Effect, type Pending, type Timeline, type Turn } from "./time";
import { condition, incapacitated, strikes, type Strike, type Health } from "./combat";
export { condition, damage, recover, type DefenseEffect, type Health, type Injury, type Strike } from "./combat";
import { equipped, takesCheckPenalty, withProficiencies, type Equipment } from "./equipment";
export type { Defense, Equipment, Item, WeaponProfile } from "./equipment";
import { advance, matches, modifier, requirements, skillAbility, type Build, type Attribute } from "./advancement";
export type { Build, Level, Progression, Attribute } from "./advancement";
import { expand, grantAliases, key, shareWornFeats } from "./grants";
import type { RulePackage } from "./catalog";
import { attributes, cmdBonusFields, explain, evaluator, RuleFailure, type Contribution, type Character, type Entry } from "./pathfinder";

export type { RulePackage, Character, Entry };
export type Diagnostic = { instance: string; id: string; field: string; message: string };
export type Imported = { value: number; includes: readonly string[] };
export type Resource = { id: string; maximum: number; spent: number; recovery?: "rest" | "daily" };
export type Control = { instance: string; pool: string; cost: number };
export type SkillAttempt = {
  die?: number;
  dc?: number;
  take?: 10 | 20;
  safe?: boolean;
  repeatableWithoutPenalty?: boolean;
  library?: boolean;
  tools?: "improvised" | "ordinary" | "masterwork";
  locateTrap?: boolean;
  magicTrap?: boolean;
};
export type Request = ({ character: Character; build?: never } | { build: Build; character?: never }) & {
  equipment?: Equipment;
  health?: Health;
  healthUnrestricted?: true;
  requireComplete?: boolean;
  timeline?: Timeline & { target: string; used?: Turn };
  compatibility?: "pathfinder" | "heroLab";
  entries: readonly Entry[];
  imported?: Readonly<Record<string, Imported>>;
  resources?: readonly Resource[];
  spent?: Readonly<Record<string,number>>;
  casters?: readonly Caster[];
  controls?: readonly Control[];
};
export type PlayContext = {
  equipment: "request" | "character" | "unknown" | "unresolved";
  unknownProficiencies: string[];
  health: "supplied" | "unrestricted" | "unknown" | "unresolved";
  missing: string[];
  requireComplete: boolean;
};
export type { Contribution };
export type Total = {
  status: "calculated" | "imported" | "unresolved";
  equipmentOmitted?: true;
  omittedRules?: string[];
  value?: number;
  lastKnown?: number;
  base?: Record<string, number>;
  sources: Contribution[];
};

function needsOwnId(source: Contribution) {
  return source.timing === "Equipment" || source.timing === "Class";
}

// JSON can carry null where TypeScript requires a number. Reject invalid
// facts before native script defaults or arithmetic can turn them into 0.
function checkNumber(field:string,value:unknown) {
  if (!Number.isFinite(value)) throw Error("Invalid numeric fact: " + field);
}
function checkTable(table:Readonly<Record<string,number>> | undefined) {
  for (const [id,value] of Object.entries(table ?? {})) checkNumber(id,value);
}
function validateFacts(request:Request) {
  const {build,character,health} = request;
  const facts = build ?? character!;
  for (const id of attributes)
    if (build || Object.hasOwn(facts.scores ?? {},id)) checkNumber(id,facts.scores?.[id]);
  for (const table of [character?.saves,character?.classes,character?.casterLevels,character?.weaponTraining,request.spent])
    checkTable(table);
  for (const weapon of Object.values(facts.weapons ?? {})) {
    checkNumber("attack",weapon.attack);
    checkNumber("damage",weapon.damage);
  }
  const equipment = request.equipment ?? character?.equipment;
  checkTable(equipment?.slots);
  if (equipment?.armorTraining !== undefined) checkNumber("armorTraining",equipment.armorTraining);
  for (const item of equipment?.items ?? []) {
    const {weapon,defense} = item;
    if (defense) {
      for (const id of ["bonus","failure","checkPenalty"] as const) checkNumber(id,defense[id]);
      if (defense.maxDex !== undefined) checkNumber("maxDex",defense.maxDex);
    }
    if (weapon) {
      for (const id of ["dice","sides","critical"] as const) checkNumber(id,weapon[id]);
      for (const id of ["threat","enhancement"] as const) if (weapon[id] !== undefined) checkNumber(id,weapon[id]);
    }
    if (item.quantity !== undefined) checkNumber("quantity",item.quantity);
    checkNumber("weight",item.weight);
  }
  for (const [id,saved] of Object.entries(request.imported ?? {})) checkNumber(id,saved.value);
  for (const [id,skill] of Object.entries(character?.skills ?? {})) {
    checkNumber(id,skill.base);
    if (skill.ranks !== undefined) checkNumber(id,skill.ranks);
  }
  if (health) {
    for (const id of ["hp","maximum","constitution"] as const) checkNumber(id,health[id]);
    for (const id of ["temporary","nonlethal"] as const) if (health[id] !== undefined) checkNumber(id,health[id]);
  }
  if (facts.speed !== undefined || build) checkNumber("speed",facts.speed);
  if (facts.concentration !== undefined) checkNumber("concentration",facts.concentration);
  for (const id of ["initiative","level","bab","sneakAttack"] as const)
    if (character?.[id] !== undefined) checkNumber(id,character[id]);
}

function targets(character: Character, field: string): string[] {
  if (field === "Attack") return ["Attack","weaponAttack"];
  if (field === "flatFooted" && character.uncannyDodge) return targets(character, "ac");
  if (field === "cmb") return ["Attack"];
  if (field === "cmd") return ["ArmorClass","tACDodge"];
  if (field === "ac" || field === "flatFooted" || field === "touch")
    return ["ArmorClass", ...(field === "touch" ? [] : ["mNatural"]), ...(field === "flatFooted" ? [] : ["tACDodge","dexCap"])];
  if (field === "speed") return ["Speed", "tSpeed"];
  if (field === "concentration") return ["tConcCheck"];
  if (["svFort", "svRef", "svWill"].includes(field)) return [field, "svAll"];
  const skill = character.skills?.[field];
  if (skill || field.startsWith("sk")) return [field, "AllSkills",
    ...(skill?.knowledge ?? field.startsWith("skKnow")) ? ["AllKnow"] : []];
  return [field];
}

// The test adapter retains its historical defaults. Public results only
// claim a final total when all of its required base facts were supplied.
function linkedAbility(character: Character, field: string) {
  const linked: Record<string, string> = {
    cmb: "aSTR", cmd: "aDEX", ac: "aDEX", touch: "aDEX", flatFooted: "aDEX", Initiative: "aDEX",
    svRef: "aDEX", svWill: "aWIS", svFort: "aCON",
  };
  return (linked[field] ?? character.skills?.[field]?.ability) as Attribute | undefined;
}

function missing(character: Character, field: string) {
  const ability = linkedAbility(character, field);
  if (ability && !Object.hasOwn(character.scores ?? {}, ability)) return ability;
  if (field.startsWith("sv") && !Object.hasOwn(character.saves ?? {}, field)) return field;
  if (field === "speed" && character.speed === undefined) return "speed";
  if (field === "Initiative" && character.initiative === undefined) return "initiative";
  if (field === "concentration" && character.concentration === undefined) return "concentration";
}

function baseTerms(character: Character, field: string) {
  const terms: Record<string, number> = {};
  if (field.startsWith("resistance:")) terms.casterLevel = character.casterLevels![field.slice(11)]!;
  const skill = character.skills?.[field];
  if (["ac","touch","flatFooted","cmd"].includes(field)) terms.base = 10;
  if (field === "cmb" || field === "cmd") terms.bab = character.bab!;
  if (field === "cmd") terms.aSTR = modifier(character.scores!.aSTR!);
  if (field === "speed") terms.speed = character.speed!;
  if (field === "Initiative") terms.initiative = character.initiative!;
  if (field === "concentration") terms.concentration = character.concentration!;
  if (field.startsWith("sv")) terms.save = character.saves![field as keyof typeof character.saves]!;
  if (skill) {
    terms.skill = skill.base;
    terms.ranks = skill.ranks ?? 0;
  }
  const ability = linkedAbility(character, field);
  if (ability && character.scores?.[ability] !== undefined) {
    const initial = modifier(character.scores[ability]);
    terms[ability] = field === "flatFooted" && !character.uncannyDodge ? Math.min(0, initial) : initial;
  }
  return terms;
}

// A failed script may already have written to the sheet. Replay from a
// fresh character without that instance rather than returning partial writes.
export function createSimulator(catalog: RulePackage) {
  const run = evaluator(catalog, true);
  const vocabulary = spellVocabulary(catalog.spellTags);
  const records = new Map(catalog.definitions.map(rule => [rule.id, rule]));
  function resolveRules(character:Character, entries:Entry[], classic:boolean, diagnostics:Diagnostic[],
    failed = new Set<string>(), advancement?:ReturnType<typeof advance>, strict = false) {
    const equipment = character.equipment;
    const unknown = new Map<string, Entry>();
    for (const id of advancement?.history.at(-1)?.unresolvedScores ?? []) unknown.set(id,{id,instance:"advancement"});
    const attempted = new Set<Entry>();
    const missingId = advancement?.missingPermanentDefinitions[0] ?? (strict ? advancement?.missingDefinitions[0] : undefined);
    let missingRule:Entry | undefined = missingId !== undefined ? {id:missingId,instance:"advancement"} : undefined;
    let graph, result;
    for (;;) {
      const errors: Diagnostic[] = [];
      graph = expand(records, entries, errors, character.classes, failed, classic);
      for (const entry of graph.attempted) attempted.add(entry);
      for (const [entry,root] of graph.missing)
        if (strict || root.permanentFromLevel !== undefined || advancement?.entries.includes(root))
          missingRule ??= entry;
      if (missingRule) for (const id of attributes) unknown.set(id,missingRule);
      try {
        result = run(character, ...graph.active);
      } catch (error) {
        if (!(error instanceof RuleFailure)) throw error;
        const { entry } = error;
        diagnostics.push({ id: entry.id, instance: key(entry), field: "evaluation", message: error.message });
        for (const target of error.targets) unknown.set(target, entry);
        failed.add(key(entry));
        continue;
      }
      const { active } = graph;
      for (const entry of attempted) {
        const rule = records.get(entry.id);
        if (!rule) continue;
        const single = rule.component === "Feat" && !classic;
        const survivor = active.find(e => e.id === entry.id && (single || key(e) === key(entry)));
        if (survivor) {
          entry.menus?.forEach((target, slot) => {
            if (survivor.menus?.[slot] !== target) unknown.set(target, entry);
          });
          continue;
        }
        for (const filter of rule.weaponFilters ?? []) {
          let matches;
          try { matches = filter ? tagFilter(filter, name => name) : undefined; }
          catch { /* An unsupported filter can affect any weapon. */ }
          const picks = character.weapons ?? {};
          for (const [id, pick] of Object.entries(picks)) {
            if (!matches || matches({ fields: { id }, tags: pick.tags ?? [] })) unknown.set(id, entry);
          }
          for (const item of equipment?.items ?? []) {
            if (item.weapon && !Object.hasOwn(picks,item.id) && !Object.hasOwn(picks,item.instance))
              unknown.set(item.instance, entry);
          }
        }
        for (const target of [...rule.targets, ...entry.menus ?? []]) unknown.set(target, entry);
      }
      // A later rule can read a failed ability even on the replay that
      // dropped its writer. Discard those writes and follow further reads.
      let retry = false;
      for (const [entry,reads] of result.abilityReads) {
        const dependency = [...reads].find(id => unknown.has(id));
        if (!dependency || failed.has(key(entry))) continue;
        diagnostics.push({id:entry.id,instance:key(entry),field:"evaluation",message:"Unresolved ability: " + dependency});
        failed.add(key(entry));
        retry = true;
      }
      if (retry) continue;
      diagnostics.push(...errors);
      return { graph, result, unknown, attempted, missingRule };
    }
  }
  function evaluate(request: Request) {
    validateFacts(request);
    const { imported, build } = request;
    if (build && !catalog.progression) throw Error("Package has no advancement rules");
    const supplied = [...request.entries];
    for (const item of (request.equipment ?? request.character?.equipment)?.items ?? []) if (item.rule && equipped(item))
      supplied.push({ id:item.rule, instance:item.instance, fields:{ gIsEquip:1 },
        ...(item.permanentFromLevel !== undefined && { permanentFromLevel:item.permanentFromLevel }) });
    const worn = new Set(supplied.slice(request.entries.length));
    const classic = request.compatibility === "heroLab";
    const timeline = request.timeline;
    const effects = timeline?.effects.filter(effect => effect.rule && effect.targets.includes(timeline.target))
      .map(effect => ({id:effect.rule!,instance:effect.instance})) ?? [];
    const currentOnly = [...effects,...[...worn].filter(e => e.permanentFromLevel === undefined)];
    const history = supplied.filter((e,i) => i < request.entries.length || e.permanentFromLevel !== undefined);
    const advancement = build && advance(build, catalog.progression!, records, history, (base,permanent,peers) => {
      const issues: Diagnostic[] = [];
      const roots = classic ? permanent : shareWornFeats(records,permanent,worn);
      // Undated effects and prior picks can occupy an instance, but
      // their current bonuses must never enter the lasting calculation.
      const occupied = new Set(peers.map(key));
      // Current gear and effects occupy sheet IDs, but do not rewrite
      // the character's earlier levels or grant permanent bonuses.
      if (base.level === build.levels.length) for (const entry of currentOnly) occupied.add(key(entry));
      const blocked = new Set(roots.map(key).filter(id => occupied.has(id)));
      const {result,unknown,attempted} = resolveRules(base,roots,classic,issues,blocked);
      const missing = [...attempted].filter(e => !records.has(e.id)).map(e => e.id);
      const scores = Object.fromEntries(Object.entries(result.scores).filter(([id,value]) =>
        !missing.length && !unknown.has(id) && Number.isFinite(value) && Object.hasOwn(base.scores ?? {},id)));
      const errors = new Set(issues.map(d => d.message));
      if (Object.keys(base.scores ?? {}).some(id => !Object.hasOwn(scores,id)))
        for (const id of blocked) errors.add("Duplicate instance ID: " + id);
      return {scores,errors:[...errors],missing};
    },worn,classic);
    const base = advancement?.character ?? request.character!;
    const loadout = request.equipment ?? base.equipment;
    const lists = Object.entries(base.classes ?? {}).filter(([,n]) => n > 0)
      .map(([id]) => catalog.progression?.proficiencies?.[id]);
    const training = lists.flatMap(list => list ?? []);
    const equipment = loadout && withProficiencies(loadout,[...training,...base.proficiencies ?? []]);
    // One confirmed proficiency is enough. A negative inference needs
    // every class list, or an explicit list for a classless profile.
    const completeTraining = lists.length ? lists.every(list => list !== undefined) : base.proficiencies !== undefined;
    const unknownProficiencies = !loadout || completeTraining ? [] : loadout.items.filter((item,index) => {
      const resolved = equipment!.items[index]!;
      return equipped(item) && ((item.weapon && item.weapon.proficient === undefined && !resolved.weapon?.proficient) ||
        (item.defense && item.defense.proficient === undefined && !resolved.defense?.proficient));
    }).map(i => i.instance);
    const casterLevels = { ...Object.fromEntries(Object.entries(base.classes ?? {})
      .filter(([id,level]) => ["Wizard","Cleric","Druid"].includes(id) && level > 0)), ...base.casterLevels };
    const character: Character = { ...base, casterLevels, ...(equipment && {
      equipment: { ...equipment, armorTraining: advancement?.features.armorTraining ?? equipment.armorTraining ?? 0 },
    }), ...((advancement?.features.uncannyDodge || (base.classes?.Rogue ?? 0) >= 4) && { uncannyDodge: true }) };
    const roots = [...supplied.filter(e => !build || e.permanentFromLevel === undefined ||
      e.permanentFromLevel <= build.levels.length), ...advancement?.entries ?? []];
    roots.push(...effects);
    const diagnostics: Diagnostic[] = [];
    const aliases = new Map<string,string>();
    const controls = new Map<string,string>();
    const entries = classic ? roots : shareWornFeats(records,roots,worn,{ controls,imports:aliases,diagnostics });
    const { graph,result,unknown,missingRule,attempted } = resolveRules(character,entries,classic,diagnostics,
      new Set(),advancement,request.requireComplete);
    const omittedRules = [...new Set([...advancement?.missingDefinitions ?? [],
      ...[...attempted].filter(entry => !records.has(entry.id)).map(key)])].sort();
    if (missingRule) for (const id of [...Object.keys(result.totals),...Object.keys(imported ?? {}),"tConcCheck"])
      unknown.set(id,missingRule);
    for (const [id,skill] of Object.entries(character.skills ?? {})) if (skill.ranksUnresolved)
      unknown.set(id,{id:"ranks",instance:"advancement"});
    const { active } = graph;
    grantAliases(records,active,roots,aliases);
    const { hero, changes, notes, scores, modifiers, weapons, local } = result;
    // A missing definition-keyed pick can refer to a weapon supplied
    // under its instance instead. Two actual picks are independent.
    for (const item of equipment?.items ?? []) {
      const failure = unknown.get(item.id);
      if (item.weapon && failure && !Object.hasOwn(local,item.id) && Object.hasOwn(local,item.instance))
        unknown.set(item.instance, unknown.get(item.instance) ?? failure);
    }
    const unavailable = new Map<string,Entry>();
    const overloaded = new Set<string>();
    type Gear = NonNullable<typeof result.gear>;
    const gear: Omit<Gear,"checkPenalty" | "lost" | "evasion"> & Partial<Pick<Gear,"checkPenalty" | "lost" | "evasion">> | undefined =
      result.gear && { ...result.gear };
    if (gear && unknown.has("aSTR")) {
      gear.problems = gear.problems.filter(message => message !== "Load is " + gear.load);
      gear.problems.push("Unresolved Strength for load");
      gear.load = "unknown";
    }
    if (gear && (gear.load === "unknown" || gear.load === "overloaded")) {
      if (gear.load === "unknown") delete gear.evasion;
      else gear.evasion = false;
      if (gear.load === "unknown") delete gear.capacity;
      delete gear.maxDex;
      delete gear.capSource;
      delete gear.checkPenalty;
      delete gear.lost;
    }
    if (gear && (unknown.has("aDEX") || character.scores?.aDEX === undefined)) delete gear.lost;
    for (const message of gear?.problems ?? [])
      diagnostics.push({ instance: "equipment", id: "equipment", field: "loadout", message });
    const gearIncomplete = !equipment || !!gear?.problems.length || !!unknownProficiencies.length;
    const requireGear = gearIncomplete && request.requireComplete;
    const totals: Record<string, Total> = {};
    // An import may be the only evidence that this field exists. Use
    // the same dependencies even if no native total can be calculated.
    for (const field of new Set([...Object.keys(result.totals), ...Object.keys(imported ?? {})])) {
      const value = result.totals[field];
      const relevant = field === "Attack" || field === "Damage" ? result.inherited[field] : field === "cmd"
        ? changes.filter(c => c.target === "tACDodge" || (c.target === "ArmorClass" && c.instance !== "size" &&
          (c.amount < 0 || cmdBonusFields.includes(c.field))))
        : field === "touch"
        ? changes.filter(c => c.field !== "tACArmor" && c.field !== "tACShield") : changes;
      const catalogSkill = catalog.progression && Object.hasOwn(imported ?? {}, field)
        ? skillAbility(catalog.progression, field) : undefined;
      const linked = linkedAbility(character, field) ?? catalogSkill;
      const physicalSkill = !!(character.skills?.[field] || catalogSkill) && takesCheckPenalty(linked);
      const related = targets(character, field);
      if (field.startsWith("resistance:")) related.push("cOverSplRs");
      if (physicalSkill) related.push("ArmorCheckPenalty");
      const sources = explain(relevant, related);
      if (field === "cmb" || field === "cmd") {
        const size = sources.findIndex(s => s.timing === "Equipment" && s.instance === "size");
        if (size >= 0) sources.splice(size,1);
        if (gear?.sizeBonus) sources.push({ id: "Size", instance: "size", timing: "Equipment",
          name: "Maneuver size modifier", field: "Bonus", target: field, amount: -gear.sizeBonus, applied: -gear.sizeBonus });
      }
      const dependencies = [linked, ...(field === "cmd" ? ["aSTR" as const] : [])];
      for (const ability of dependencies) if (ability) {
        related.push(ability);
        let score = character.scores?.[ability];
        const apply = (n: number) => field === "flatFooted" && !character.uncannyDodge ? Math.min(0, modifier(n)) : modifier(n);
        for (const source of explain(changes, [ability])) {
          const next = score === undefined ? undefined : score + source.applied;
          sources.push({ ...source, applied: score === undefined || next === undefined ? 0 : apply(next) - apply(score) });
          score = next;
        }
      }
      const loadDependent = gear && (["ac","touch","speed"].includes(field) ||
        (character.uncannyDodge && field === "flatFooted") || physicalSkill);
      // An impossible carried load needs a decision about what to drop,
      // lift or drag. No ordinary encumbrance row applies to this state.
      if (loadDependent && gear.load === "overloaded") {
        diagnostics.push({ instance: "load", id: "Encumbrance", field,
          message: "Carried weight exceeds maximum load. Resolve the loadout first." });
        overloaded.add(field);
      }
      if (loadDependent) related.push("aSTR");
      // Missing gear also means missing item rules. Their destinations
      // need not be physical fields (e.g. a cloak affecting Will).
      const usesGear = !equipment || physicalSkill ||
        ["ac","touch","flatFooted","speed","Attack","Initiative","cmb","cmd"].includes(field);
      const affected = missingRule ? field : related.find(id => unknown.has(id));
      if (affected) unavailable.set(field, unknown.get(affected)!);
      else if (usesGear && requireGear) unavailable.set(field,{id:"equipment"});
      const required = affected ?? missing(character, field) ??
        (loadDependent && gear.load === "unknown" ? "aSTR" : usesGear && requireGear ? "equipment" : undefined);
      if (required && !Object.hasOwn(imported ?? {}, field)) {
        const source = unknown.get(required);
        diagnostics.push(source ? { instance: key(source), id: source.id, field,
          message: "Unavailable contribution from " + key(source) } :
          { instance: "character", id: required, field, message: "Missing base fact: " + required });
        totals[field] = { status: "unresolved", sources };
      } else if (!required && !overloaded.has(field) && value !== undefined)
        totals[field] = { status: "calculated", value, base: baseTerms(character, field), sources,
          ...(!equipment && {equipmentOmitted:true}) };
      else totals[field] = { status: "unresolved", sources };
    }
    for (const [field, saved] of Object.entries(imported ?? {})) {
      const sources = totals[field]?.sources ?? [];
      const expired = saved.includes.filter(id => {
        if (sources.some(s => s.instance === id && needsOwnId(s))) return false;
        if (controls.has(id) && !aliases.has(id)) return true;
        if (equipment?.items.some(item => item.instance === id && !item.rule && equipped(item))) return false;
        const owner = aliases.get(id) ?? id;
        const entry = active.find(e => key(e) === owner);
        if (!entry) return true;
        const fields = result.entries[owner]!;
        const definition = records.get(entry.id)!;
        const activation = definition.tags.includes("User.Activation");
        return fields.pIsOn === 0 || fields.gIsEquip === 0 || (activation && fields.abilActive === 0);
      });
      // An alias covers only the shared rule. Each physical source needs
      // its own ID even when the same item also owns the shared feat.
      const included = new Set(saved.includes);
      const shared = new Set(saved.includes.map(id => aliases.get(id)));
      const added = sources.filter(source => !included.has(source.instance) &&
        (needsOwnId(source) || !shared.has(source.instance)));
      const uncertain = unavailable.get(field);
      if (!expired.length && !added.length && !uncertain && !overloaded.has(field)) {
        totals[field] = { status: "imported", value: saved.value, sources: [] };
        continue;
      }
      totals[field] = { status: "unresolved", lastKnown: saved.value, sources: [] };
      const causes = new Map(expired.map(instance => [instance, entries.find(e => key(e) === instance)?.id ?? instance]));
      for (const source of added) causes.set(source.instance, source.id);
      if (uncertain) causes.set(key(uncertain), uncertain.id);
      for (const [instance,id] of causes)
        diagnostics.push({ instance, id, field, message: "Effect changed. Recalculation requires the original breakdown." });
    }
    if (omittedRules.length) for (const total of Object.values(totals))
      if (total.status !== "unresolved") total.omittedRules = omittedRules;
    for (const entry of active) {
      const instance = key(entry);
      const fields = result.entries[instance]!;
      for (const field of result.checkReads.get(fields) ?? []) {
        if (totals[field]?.value === result.totals[field]) continue;
        delete fields.livename;
        diagnostics.push({ instance, id: entry.id, field: "livename",
          message: "Cannot determine the title because the native total is unavailable or differs for " + field });
      }
    }
    // A bad menu selection belongs to the explicit pick. Validate the
    // physical item's own rule without applying a second copy to the sheet.
    const usable = new Set<string>();
    for (const item of worn) {
      const owner = controls.get(key(item));
      if (owner === undefined) continue;
      if (active.some(e => key(e) === owner)) usable.add(key(item));
      else if (!aliases.has(key(item)) && roots.filter(e => key(e) === owner).length === 1) {
        const trial = expand(records,[item],[],character.classes,new Set(),false,false);
        if (trial.blocked.has(key(item))) continue;
        try {
          const checked = run(character,...trial.active);
          if (![...checked.abilityReads.values()].some(reads => [...reads].some(id => unknown.has(id))))
            usable.add(key(item));
        } catch (error) {
          if (!(error instanceof RuleFailure)) throw error;
        }
      }
    }
    const incompleteProgression = !!advancement?.missingPermanentDefinitions.length;
    const { actions,resources,unresolvedPools,recoverable } = resourcesFor(request,catalog.pools ?? [],character,
      advancement?.permanentScores ?? character.scores, advancement?.features ?? {},active,usable,diagnostics,
      incompleteProgression,catalog.progression,advancement?.unresolvedFeatures);
    for (const [id, weapon] of Object.entries(character.weapons ?? {})) {
      const required = [weapon.attackAbility, weapon.damageAbility].find(ability =>
        ability && (unknown.has(ability) || character.scores?.[ability] === undefined));
      if (required || requireGear || missingRule || unknown.has(id) || unknown.has("Attack") || unknown.has("Damage")) {
        delete weapons[id];
        diagnostics.push({ instance: id, id, field: "weapon", message: "Unresolved weapon input: " + (required ?? id) });
      }
    }
    for (const id of Object.keys(scores)) if (!Object.hasOwn(character.scores ?? {}, id) || unknown.has(id)) {
      delete scores[id];
      delete modifiers[id];
    }
    const rogue = character.classes?.Rogue ?? 0;
    const fighter = character.classes?.Fighter ?? 0;
    const featureCount = (id:string) => advancement ? advancement.features[id] ?? 0 : !fighter ? 0 :
      catalog.progression?.classes.Fighter?.features[id]?.filter(at => at <= fighter).length;
    const mastery = featureCount("armorMastery");
    const armorBlocks = equipment?.items.some(i => equipped(i) && (i.defense?.kind === "medium" || i.defense?.kind === "heavy"));
    const canImprove = advancement ? !!advancement.features.improvedEvasion : rogue >= 10 ? undefined : false;
    const defenses = {
      bravery: featureCount("bravery"),
      armorMastery: mastery === undefined || (mastery && !equipment) ? undefined : mastery && equipment?.items.some(i => i.defense && equipped(i)) ? 5 : 0,
      improvedEvasion: canImprove === false || armorBlocks ? false : !gear || gear.load === "unknown" ? undefined :
        gear?.evasion === false ? false : canImprove,
      trapfinding: rogue ? Math.max(1, Math.floor(rogue / 2)) : 0,
      trapSense: Math.floor(rogue / 3),
      evasion: rogue < 2 || armorBlocks ? false : gear?.evasion,
      uncannyDodge: !!character.uncannyDodge,
      improvedUncannyDodge: rogue >= 8,
    };
    const enhancements = {
      attack: result.inherited.Attack.filter(c => c.field === "BonEnhance"),
      damage: result.inherited.Damage.filter(c => c.field === "BonEnhance"),
    };
    const resistanceChecks = Object.fromEntries(Object.keys(casterLevels).map(id => [id,totals["resistance:" + id]]));
    const checks = Object.fromEntries(Object.entries(totals).filter(([id]) => id.startsWith("sk")).map(([id,total]) => {
      const skill = character.skills?.[id];
      const trainedOnly = skill?.trainedOnly ?? matches(catalog.progression?.trainedOnly ?? ["skUseMagic"],id);
      const ranks = skill?.ranks;
      const reasons = total.value === undefined ? ["Unresolved check modifier"] : [];
      if (trainedOnly && !skill?.ranksUnresolved && !(ranks && Number.isSafeInteger(ranks) && ranks > 0)) reasons.push("Training required");
      const knowledge = skill?.knowledge ?? id.startsWith("skKnow");
      return [id,{ modifier: total.value, trainedOnly, ranks, available: !reasons.length, reasons,
        ...(knowledge && !skill?.ranksUnresolved && !ranks && { maximumDC:10 }) }];
    }));
    const constitution = scores.aCON;
    const current = request.health;
    const level = character.level ?? Object.values(character.classes ?? {}).reduce((a,b) => a+b,0);
    const maximum = constitution === undefined ? undefined : advancement?.hp !== undefined
      ? advancement.history.reduce((sum,step) => sum + Math.max(1,step.roll! + modifier(constitution)),advancement.favoredHP)
      : !build && current && level && (current.constitution === constitution ||
        (current.constitution >= 10 && constitution >= 10))
        ? current.maximum + level * (modifier(constitution) - modifier(current.constitution)) : undefined;
    const health = current && maximum !== undefined && constitution !== undefined ?
      { ...current, maximum, constitution, hp: maximum - (current.maximum - current.hp) } :
      !build && !unknown.has("aCON") && (constitution === undefined || current?.constitution === constitution) ? current : undefined;
    if (current && !health) diagnostics.push({ instance: "character", id: "aCON", field: "hp",
      message: "Health requires resolved Constitution and complete Hit Dice" });
    const context:PlayContext = {
      equipment: !equipment ? "unknown" : gearIncomplete ? "unresolved" : request.equipment ? "request" : "character",
      unknownProficiencies,
      health: current ? health ? "supplied" : "unresolved" : request.healthUnrestricted ? "unrestricted" : "unknown",
      missing:[], requireComplete:!!request.requireComplete,
    };
    if (context.equipment === "unknown" || context.equipment === "unresolved") context.missing.push("equipment");
    if (context.health === "unknown" || context.health === "unresolved") context.missing.push("health");
    if (omittedRules.length) context.missing.push("rule definition");
    const limits = current && !health ? ["Unresolved health"] : incapacitated(health);
    if (incompleteProgression) limits.push("Unresolved rule definition");
    if (context.requireComplete) for (const field of context.missing)
      if (!limits.includes("Unresolved " + field)) limits.push("Unresolved " + field);
    const restricted = health && ["staggered","disabled"].includes(condition(health));
    const turn = timeline ? guidance(timeline,timeline.target,timeline.used,!!restricted) : undefined;
    if (limits.length) for (const action of [...actions,...turn ?? [],...Object.values(checks)]) {
      action.reasons.push(...limits);
      action.available = false;
    }
    const abilities = Object.fromEntries(Object.entries(character.scores ?? {}).map(([id,base]) => {
      const lasting = advancement ? advancement.permanentScores[id as Attribute] : base;
      return [id,{ base, lasting, score:scores[id], modifier:modifiers[id], sources:explain(changes,[id]) }];
    }));
    const fields = { ...hero.sheet };
    for (const id of unknown.keys()) {
      delete fields[id];
      delete local[id];
    }
    if (totals.speed?.status !== "calculated") delete fields.tSpeed;
    return { context, limits, incompleteProgression, abilities, equipment, restricted, enhancements, checks, resistanceChecks, maximumHP:maximum ?? health?.maximum,
      ...(health && { health, condition: condition(health) }),
      ...(turn && { turn }), defenses, ...(gear && { gear }), local, unresolved: [...unknown.keys()].sort(), ...(advancement && { advancement }), grants: graph.grants, blocked: [...graph.blocked], revision: catalog.revision,
      fields, totals, scores, modifiers, weapons, entries: result.entries, conditions: result.conditions,
      resolution:{sharedRules:Object.fromEntries(controls),importAliases:Object.fromEntries(aliases)},
      notes, diagnostics, actions, resources, unresolvedPools, recoverable, level };
  }
  function check(request: Request, skill: string, input: SkillAttempt = {}) {
    const result = evaluate(request);
    const row = Object.hasOwn(result.checks,skill) ? result.checks[skill] : undefined;
    const reasons = [...row?.reasons ?? ["Unknown skill",...result.limits]];
    const { die,dc,take } = input;
    if (row?.maximumDC && !input.library && (dc === undefined || dc > row.maximumDC))
      reasons.push("Untrained Knowledge requires DC 10 or lower or a library");
    if (take && (die !== undefined || !input.safe || skill === "skUseMagic"))
      reasons.push("Cannot take " + take);
    if (take === 20 && (!input.repeatableWithoutPenalty || skill.startsWith("skKnow")))
      reasons.push("Taking 20 requires time and harmless retries");
    if (die !== undefined && (!Number.isInteger(die) || die < 1 || die > 20)) reasons.push("Invalid d20 result");
    const trapfinding = result.defenses.trapfinding;
    if (skill === "skDisable" && input.magicTrap && !trapfinding) reasons.push("Trapfinding required");
    const tools = skill === "skDisable" && input.tools ? { ordinary:0,masterwork:2,improvised:-2 }[input.tools] : 0;
    const trap = skill === "skDisable" || skill === "skPercep" && input.locateTrap ? trapfinding : 0;
    const modifier = row?.modifier === undefined ? undefined : row.modifier + tools + trap;
    const roll = take ?? die;
    const total = !reasons.length && modifier !== undefined && roll !== undefined ? modifier + roll : undefined;
    const applicable = targets(result.advancement?.character ?? request.character!,skill);
    return { context:result.context,available:!reasons.length,reasons,modifier,tools,trap,total,
      ...(total !== undefined && dc !== undefined && { passed:total >= dc }),
      notes:result.notes.filter(note => applicable.includes(note.target)) };
  }
  function resolve(request: Request, instance: string, operation: "spend" | "restore" = "spend") {
    const { actions,resources,limits,context } = evaluate(request);
    const action = actions.find(control => control.instance === instance);
    if (!action) return { context, reasons: ["Unknown control"] };
    const reasons = action.reasons.filter(reason => operation !== "restore" ||
      (reason !== "Insufficient uses" && (!limits.includes(reason) || context.requireComplete && !!context.missing.length)));
    if (reasons.length) return { context, reasons };
    const pool = resources.find(resource => resource.id === action.pool)!;
    const after = pool.spent + (operation === "spend" ? action.cost : -action.cost);
    if (after < 0 || after > pool.maximum) return { context, reasons: ["Outside pool limits"] };
    return { context, reasons: [], change: { instance, pool: pool.id, before: pool.spent, after } };
  }
  function preview(request: Request, build: Build, equipment = request.equipment ?? request.character?.equipment) {
    const { character: _original, ...facts } = request;
    const before = evaluate(request);
    const next = { ...facts, build, ...(equipment && { equipment }) };
    const proposed = evaluate(next);
    const conflicts = proposed.diagnostics.map(d => ({ id:d.instance, field:d.field, message:d.message }));
    const totals = [...new Set([...Object.keys(before.totals),...Object.keys(proposed.totals)])].sort().flatMap(id => {
      const a = before.totals[id], b = proposed.totals[id];
      return a?.status === b?.status && a?.value === b?.value ? [] : [{ id, before:a, after:b }];
    });
    // A known expenditure survives an unknown maximum. Compare pool
    // presence independently of the rows with calculated capacities.
    const retained = new Set([...proposed.resources,...proposed.unresolvedPools].map(p => p.id));
    const spent = new Set([...before.resources,...before.unresolvedPools].filter(p => p.spent).map(p => p.id));
    for (const id of spent) if (!retained.has(id))
      conflicts.push({ id, field:"pool", message:"Spent pool would disappear" });
    const resources = [...new Set([...before.resources,...proposed.resources].map(pool => pool.id))].sort().map(id => {
      const a = before.resources.find(pool => pool.id === id), b = proposed.resources.find(pool => pool.id === id);
      return { id, before:a, after:b };
    });
    const target = request.timeline?.target;
    const local = (request.casters ?? []).filter(c => !target || !c.actor || c.actor === target);
    const casters = local.map(caster => {
      const id = caster.id;
      const previous = (before.advancement?.classes ?? request.character?.classes)?.[caster.class];
      const old = previous && catalog.spells ? spells(request,caster) : undefined;
      const current = proposed.advancement!.classes[caster.class] && catalog.spells ? spells(next,caster) : undefined;
      if (proposed.incompleteProgression) {
        conflicts.push({ id,field:"caster",message:"Unresolved casting progression" });
      } else if (!current) {
        conflicts.push({ id,field:"caster",message:"Casting progression unavailable" });
        for (const level of Object.keys(caster.learned ?? {}))
          conflicts.push({id,field:"learned/"+level,message:"Wizard level no longer available"});
      } else {
        for (const {level,message} of current.learningIssues)
          conflicts.push({id,field:"learned/"+level,message});
        for (const { preparation,reasons } of current.preparationIssues)
          for (const message of reasons) conflicts.push({ id,field:preparation,message });
        if (current.capacityStatus === "unresolved")
          conflicts.push({id,field:"slots",message:"Unresolved spell capacity"});
        function checkSpent(field:string, spent:number, maximum:number | undefined, name:string) {
          if (spent && (maximum === undefined || spent > maximum))
            conflicts.push({id,field,message:maximum === undefined ? "Unresolved " + name.toLowerCase() + " capacity" :
              name + " expenditure exceeds capacity"});
        }
        checkSpent("channel",caster.channelSpent ?? 0,current.channel("heal").maximum,"Channel");
        for (const [domain,spent] of Object.entries(caster.domainSpent ?? {}))
          checkSpent(domain,spent,current.domainPower(domain).maximum,"Domain");
      }
      return { id, before:old?.slots ?? [], after:current?.slots ?? [], preparations:caster.preparations };
    });
    const pending = request.timeline?.pending;
    if (pending && (!pending.actor || pending.actor === target)) for (const cost of pending.costs) {
      const caster = local.find(c => c.id === cost.source);
      // For older casts without an actor, only the caster can identify
      // a different owner. A missing caster still needs reconciliation.
      if (!pending.actor && !caster && request.casters?.some(c => c.id === cost.source)) continue;
      if (cost.kind === "slot" && (!caster || !caster.preparations.some(p => p.id === cost.id && !p.spent)))
        conflicts.push({ id:cost.source, field:cost.id, message:"Pending cast needs its original preparation" });
      if (cost.kind === "bond" && (caster?.class !== "Wizard" || caster.bondSpent ||
        (proposed.advancement!.choices.bond?.[0] ?? caster.bond) !== "object"))
        conflicts.push({ id:cost.source,field:cost.id,message:"Pending cast needs its original bonded object" });
    }
    return { before, proposed, conflicts, totals, resources, casters, next,
      issues: proposed.advancement!.issues, outstanding: proposed.advancement!.outstanding };
  }
  function metamagic(request: Request, id: string, caster: string, tags: string[] = []) {
    return modifierFor(evaluate(request).entries,id,caster,tags);
  }
  function modifierFor(entries: ReturnType<typeof evaluate>["entries"], id:string, caster:string, tags:readonly string[]) {
    const power = records.get(id);
    if (!power || power.component !== "Metamagic") return { reasons: ["Missing metamagic definition"] };
    try { checkSpellTags(tags,vocabulary); }
    catch (error) { return { reasons:[String(error)],slotIncrease:Number(power.defaults.mmLevel) }; }
    const reasons = requirements(power, { tags:[...tags], knownTags:catalog.spellTags ?? [], carrierTags: ["SpellType." + caster] });
    for (const group of ["sRange.","sDuration."]) {
      if (power.requirements.some(rule => rule.script.includes("tagis[" + group)) &&
        !hasSpellFact(tags,group)) reasons.push("Missing spell metadata: " + group.slice(0,-1));
    }
    for (const tag of power.tags) if (tag.startsWith("MMPrereq.")) {
      const required = tag.slice("MMPrereq.".length);
      if (!Object.values(entries).some(pick => pick.id === required)) reasons.push("Requires " + required);
    }
    const effect = catalog.metamagicEffects?.[id];
    return { reasons, slotIncrease: Number(power.defaults.mmLevel), ...(effect && { effect }) };
  }
  function attack(request: Request, input: Strike) {
    const { context, advancement, totals, modifiers, gear, turn, local, enhancements, unresolved, equipment, limits:healthLimits,restricted } = evaluate(request);
    const character = advancement?.character ?? request.character!;
    const limits = input.opportunity && request.timeline ? occupied(request.timeline,request.timeline.target)
      : turn?.find(row => row.action === (input.mode === "single" ? "standard" : "fullAttack"))?.reasons;
    return { context,damagePreview:!input.outcomes,...strikes({ local, enhancements, unresolved, ...(equipment && { equipment }), totals, modifiers,
      training: character.weaponTraining ?? {}, ...(character.weaponMastery && { mastery: character.weaponMastery }),
      ...(character.bab !== undefined && { bab: character.bab }),
      sneakAttack: advancement?.features.sneakAttack ?? character.sneakAttack ?? Math.ceil((character.classes?.Rogue ?? 0) / 2),
      problems: [...new Set([...gear?.problems ?? [], ...limits ?? [], ...healthLimits,
        ...restricted && input.mode !== "single" ? ["Cannot make a full attack"] : []])] }, input) };
  }
  function rest(request: Request, options: { hours?: number; interrupted?: boolean; newDay?: boolean; release?: readonly string[] } = {}) {
    const { context,diagnostics,recoverable,level,health } = evaluate(request);
    const invalid = diagnostics.filter(d => d.field === "pool");
    const hours = options.hours ?? 8;
    if (!Number.isSafeInteger(hours) || hours < 1 || hours > 24) throw Error("Expected 1 to 24 hours");
    const reasons = request.timeline?.pending ? ["Resolve or interrupt the pending cast first"] : [];
    if (context.requireComplete) for (const field of context.missing) reasons.push("Unresolved " + field);
    if (request.health && (!health || !level)) reasons.push("Missing health or level");
    if (health && ["dying","dead"].includes(condition(health))) reasons.push("Cannot rest while dying or dead");
    const complete = !options.interrupted && hours >= 8 && !reasons.length;
    const changes = recoverable.filter(pool => pool.spent &&
      ((complete && pool.recovery === "rest") || (options.newDay && pool.recovery === "daily")))
      .map(pool => ({ pool: pool.id, before: pool.spent, after: 0 }));
    if (reasons.length) return { context, changes:[], diagnostics:invalid, reasons };
    const ticks = hours * 600;
    const elapsed = elapse(request.timeline ?? { effects:[] },ticks,options.release);
    const next: Request = { ...request,
      ...(request.timeline && { timeline:{ target:request.timeline.target,effects:elapsed.effects } }),
      ...(request.resources && { resources:request.resources.map(pool =>
        changes.some(c => c.pool === pool.id) ? { ...pool,spent:0 } : pool) }),
      ...(request.spent && { spent:Object.fromEntries(Object.entries(request.spent)
        .map(([id,n]) => [id,changes.some(c => c.pool === id) ? 0 : n])) }),
      ...(request.casters && options.newDay && { casters:request.casters.map(caster =>
        ({ ...caster,channelSpent:0,domainSpent:{},bondSpent:false })) }),
    };
    const after = evaluate(next);
    if (health && !after.health) return { context, changes:[], diagnostics:after.diagnostics, reasons:["Cannot reconcile health after rest"] };
    if (after.health && ["dead","dying"].includes(condition(after.health)))
      return { context, changes:[], diagnostics:invalid, reasons:["Resolve health at effect expiry first"] };
    const healed = complete && after.health ? Math.min(level * (hours === 24 ? 2 : 1),
      Math.max(0,after.health.maximum - after.health.hp)) : 0;
    const nonlethal = Math.min(after.health?.nonlethal ?? 0,level * hours);
    if (after.health) next.health = { ...after.health,hp:after.health.hp + healed,
      nonlethal:(after.health.nonlethal ?? 0) - nonlethal };
    return { context, changes, diagnostics:invalid, reasons, ticks, healed:health ? healed : undefined,
      nonlethal:health ? nonlethal : undefined, expired:elapsed.expired,
      next, proposed:evaluate(next) };
  }
  function masterStrike(request:Request, input:MasterStrike) {
    const result = evaluate(request);
    const character = result.advancement?.character ?? request.character!;
    return {context:result.context,...strike(character.classes?.Rogue ?? 0,result.scores.aINT,result.limits,input)};
  }
  function spells(request: Request, caster: Caster) {
    if (caster.casterLevel !== undefined) checkNumber("casterLevel",caster.casterLevel);
    if (caster.startingIntelligence !== undefined) checkNumber("startingIntelligence",caster.startingIntelligence);
    if (caster.channelSpent !== undefined) checkNumber("channelSpent",caster.channelSpent);
    for (const table of [caster.capacityScores,caster.learningOverrides,caster.domainSpent]) checkTable(table);
    const familiar = caster.familiar?.base;
    if (familiar) {
      for (const id of ["dice","naturalArmor","sizeAttack","strength","dexterity","constitution","wisdom"] as const)
        checkNumber(id,familiar[id]);
      checkTable(familiar.ranks);
    }
    const result = evaluate(request);
    const character = result.advancement?.character ?? request.character!;
    const truncated = !!request.build && result.level < request.build.levels.length;
    // A class after the break is still a requested caster. Keep the
    // unresolved API available without publishing a derived level.
    const level = truncated ? request.build.levels.filter(step => step.class === caster.class).length :
      character.classes?.[caster.class];
    const attribute = caster.class === "Wizard" ? "aINT" : "aWIS";
    const score = result.scores[attribute];
    if (!catalog.spells || !level) throw Error("Missing spell list or casting class level");
    const charisma = result.scores.aCHA;
    const choices = result.advancement?.choices;
    const school = choices?.school?.[0];
    const bond = choices?.bond?.[0];
    const source = { ...(request.timeline && { actor: request.timeline.target }), ...caster, ...(school && { school }),
      ...(choices?.domain && { domains: choices.domain }) };
    if (bond === "familiar" || bond === "object") source.bond = bond;
    const resistance = result.resistanceChecks[caster.class];
    const cl = caster.casterLevel ?? character.casterLevels?.[caster.class] ?? level;
    const { incompleteProgression } = result;
    const castingResult = casting(catalog.spells, { ...source, casterLevel: cl }, { context:result.context,level, score, charisma,
      incompleteProgression,
      ...(!truncated && source.bond === "familiar" && caster.class === "Wizard" &&
        { familiarStats:familiarStats(level,character,result.level,result.maximumHP,caster.familiar?.base) }),
      ...(result.gear && {failure:result.gear.failure,hands:castingHands(result.gear.hands,result.equipment),
        equipment:result.equipment}),
      metamagic:(id,tags) => modifierFor(result.entries,id,caster.class === "Wizard" ? "cHelpWiz" : "cHelpClr",tags),
      currentWizard:result.advancement?.history.at(-1)?.class === "Wizard",
      baseIntelligence:character.scores?.aINT,
      intelligence:result.advancement?.history.filter(step => step.class === "Wizard").map(step => step.intelligence) ?? [],
      limits:result.limits, restricted:!!result.restricted,
      ...(request.timeline && { timeline: request.timeline }),
      ...(resistance?.value !== undefined && { resistanceCheck: resistance.value + cl - (character.casterLevels?.[caster.class] ?? level) }),
      capacity: incompleteProgression ? undefined : caster.capacityScores?.[attribute] ?? result.abilities[attribute]?.lasting,
      initial: caster.startingIntelligence ?? (result.advancement
        ? result.advancement.history.find(step => step.class === "Wizard")?.intelligence : character.scores?.aINT),
      channelScore: incompleteProgression ? undefined : caster.capacityScores?.aCHA ?? result.abilities.aCHA?.lasting,
      concentrationBonus: result.unresolved.includes("tConcCheck") ? undefined : result.fields.tConcCheck,
    }, catalog.powers,caster);
    return { ...castingResult,
      casterLevelSource:incompleteProgression ? "unresolved" : caster.casterLevel !== undefined ? "caster" :
        character.casterLevels?.[caster.class] !== undefined ? "character" : "class",
      capacitySource:castingResult.capacityStatus === "unresolved" ? "unresolved" :
        caster.capacityScores?.[attribute] !== undefined ? "caster" : result.advancement ? "advancement" : "character",
    } as const;
  }
  function activate(request: Request, item: SpellItem, input: Omit<Cast,"via"> & { rolls?: DeviceChecks["rolls"] }) {
    if (!catalog.spells) throw Error("Missing spell list");
    const { context,checks, scores, limits,restricted,gear,equipment } = evaluate(request);
    const skill = checks.skUseMagic;
    const activation = { modifier: skill?.modifier, reasons: skill?.reasons ?? ["Missing Use Magic Device check"],
      ...(input.rolls && { rolls: input.rolls }) };
    return casting(catalog.spells,{ id: item.id, class: item.tradition, preparations: [],
      ...(request.timeline && { actor: request.timeline.target }) }, {
      context,level: 0, activation, limits, restricted:!!restricted,
      ...(gear && {failure:gear.failure,hands:castingHands(gear.hands,equipment),equipment}),
      score: scores[item.tradition === "Wizard" ? "aINT" : "aWIS"],
      ...(request.timeline && { timeline: request.timeline }), capacity: undefined, charisma: undefined,
      initial: undefined, channelScore: undefined, concentrationBonus: undefined,
    }).cast({ ...input, via: { kind: "item", item } });
  }
  return { evaluate, check, resolve, preview, metamagic, attack, rest, spells, activate, masterStrike };
}
