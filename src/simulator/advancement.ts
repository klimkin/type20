import type { Definition } from "./catalog";
import type { Character, Entry } from "./pathfinder";
import { expand, key as instanceKey, shareWornFeats } from "./grants";
import { hero, type Options } from "./expressions";
import { valid } from "./script";

export type Attribute = keyof NonNullable<Character["scores"]>;
type Save = keyof NonNullable<Character["saves"]>;
type Schedule = Readonly<Record<string, readonly number[]>>;
export type Progression = {
  proficiencies?: Readonly<Record<string, readonly string[]>>;
  trainedOnly?: readonly string[];
  initiativeFeature?: { name:string; class:string; divisor:number; minimum:number };
  optionSlots?: Readonly<Record<string,Readonly<Record<string,string>>>>;
  featureRules?: Readonly<Record<string,string>>;
  optionRequirements?: Readonly<Record<string, Readonly<Record<string,{
    level?: number; feature?: string; intelligence?: number; requiresRule?: boolean;
  }>>>>;
  races?: Readonly<Record<string, { ranksPerLevel: number; bonusFeats: readonly number[] }>>;
  classes: Readonly<Record<string, {
    die: number;
    attack: 2 | 3 | 4;
    good: readonly Save[];
    ranks: number;
    skills: readonly string[];
    features: Schedule;
    choices: Schedule;
  }>>;
  options: Readonly<Record<string, Readonly<Record<string, Schedule>>>>;
  skills: Readonly<Partial<Record<Attribute, readonly string[]>>>;
  featCategories?: Readonly<Record<string, readonly string[]>>;
};

export type Level = {
  class: string;
  replaceCombatFeat?: { from:string; to:string };
  roll?: number;
  benefit?: "hp" | "rank";
  increase?: Attribute;
  ranks?: readonly string[];
  choices?: Readonly<Record<string, readonly string[]>>;
};
export type Build = Pick<Character, "concentration" | "weapons" | "proficiencies" | "knownTags" | "creatureTypes"> & {
  scores: Record<Attribute, number>;
  levels: readonly Level[];
  featSwitches?: Readonly<Record<string,boolean>>;
  favored?: string;
  speed: number;
  races?: readonly string[];
};
type Issue = { level: number; field: string; id: string; message: string };
type Choice = { level: number; field: string; remaining: number };

export const modifier = (score: number) => Math.floor((score - 10) / 2);
export function attacks(bab: number) {
  const series = [bab];
  for (let next = bab - 5; next > 0 && series.length < 4; next -= 5) series.push(next);
  return series;
}

export function matches(list: readonly string[], id: string) {
  return list.some(pattern => pattern === id || (pattern.endsWith("*") && id.startsWith(pattern.slice(0,-1))));
}

export function skillAbility(catalog: Progression, id: string) {
  return (Object.keys(catalog.skills) as Attribute[]).find(key => matches(catalog.skills[key]!, id));
}

export function requirements(rule: Definition, options: Options, earned?:Readonly<Record<string,number>>) {
  const reasons: string[] = [];
  for (const test of rule.requirements) {
    try {
      if (!valid(test.script, {}, options)) reasons.push(test.message);
    } catch (error) {
      // An additional uncertain rank cannot undo an earlier purchase.
      // For a single unknown skill, prove the condition with the same
      // script at every count from the known floor to the Hit Dice cap.
      if (earned && options.level && options.ranks) {
        const unknown = new Set([...test.script.matchAll(/#skillranks\[(\w+)\]/g)]
          .map(m => m[1]!).filter(id => options.ranks![id] === undefined));
        if (unknown.size === 1) {
          const id = [...unknown][0]!;
          let count = earned[id] ?? 0;
          try {
            for (;count <= options.level;count++) {
              const ranks = new Proxy(options.ranks,{get:(values,k:string) => k === id ? count : values[k]});
              if (!valid(test.script,{}, {...options,ranks})) break;
            }
            if (count > options.level) continue;
          } catch { /* Another missing input still prevents qualification. */ }
        }
      }
      reasons.push(test.message + " (" + String(error) + ")");
    }
  }
  return reasons;
}

// Each Hit Die can earn extra ranks at a later level. Keep those
// increases separate so a subsequent loss reverses the right awards.
type RankAward = { level: number; count: number };
function reviseRanks(awards: RankAward[][], changes: number[], level: number, outstanding: Choice[]) {
  const lost = new Map<number,number>();
  for (const [index,change] of changes.entries()) {
    const die = awards[index]!;
    if (change > 0) die.push({level,count:change});
    let loss = -change;
    while (loss > 0) {
      const latest = die[die.length - 1]!;
      const removed = Math.min(loss,latest.count);
      lost.set(latest.level,(lost.get(latest.level) ?? 0) + removed);
      latest.count -= removed;
      if (!latest.count) die.pop();
      loss -= removed;
    }
  }
  const delta = changes.reduce((sum,n) => sum + n,0);
  if (delta >= 0) return delta;
  // Preserve actual skill selections. Where the withdrawn award has
  // already been spent, use the newest remaining open choices first.
  let loss = -delta;
  const open = outstanding.filter(choice => choice.field === "ranks");
  for (const choice of open) {
    const removed = Math.min(choice.remaining,lost.get(choice.level) ?? 0);
    choice.remaining -= removed;
    loss -= removed;
  }
  for (const choice of open.reverse()) {
    const removed = Math.min(choice.remaining,loss);
    choice.remaining -= removed;
    loss -= removed;
    if (!choice.remaining) outstanding.splice(outstanding.indexOf(choice),1);
  }
  return delta;
}

type Scores = Partial<Build["scores"]>;
type Lasting = (base: Character, effects: Entry[], peers:Entry[]) => { scores:Scores; errors:string[]; missing:string[] };
type ScoreStatus = "calculated" | "unresolved";
type ScoreConflict = {reserved:Entry[]; rejected:Set<string>; released?:string};
type Exchange = {level:number; original:Entry; replacement:Entry; lost:Set<string>};
type MissingGrant = {level:number; owner:string; id:string};
type Refusal = {reason:string; missing:MissingGrant[]};

// A ring can host a permanently owned grant. Follow the grant edges
// from the given roots, keeping only the feats that survived expansion.
function ownedFeats(records:Map<string,Definition>, graph:ReturnType<typeof expand>, roots:Entry[]) {
  const permanent = new Set(roots.map(instanceKey));
  const children = new Map<string,string[]>();
  for (const [child,parents] of Object.entries(graph.grants)) for (const parent of parents) {
    const list = children.get(parent) ?? [];
    list.push(child);
    children.set(parent,list);
  }
  for (const key of permanent) for (const child of children.get(key) ?? []) permanent.add(child);
  return graph.active.filter(e => permanent.has(instanceKey(e)) && records.get(e.id)?.component === "Feat")
    .map(e => e.id);
}

// Check the same compiled conditions on either side of the trade. A
// supplied feat has no recorded qualification and must first be eligible.
function dependsOnExchange(rule:Definition, facts:Options, before:Set<string>, after:Set<string>, selected=false) {
  const prior = {...hero(),feats:before}, retained = {...hero(),feats:after};
  let required = false;
  for (const test of rule.requirements) {
    try {
      if (!valid(test.script,{}, {...facts,hero:prior})) {
        if (!selected) return false;
      } else if (!valid(test.script,{}, {...facts,hero:retained})) required = true;
    } catch {
      // An unrelated unsupported condition cannot create a dependency.
      for (const feat of before) if (!after.has(feat) && (test.script.includes("#hasfeat[" + feat + "]") ||
        test.script.includes("hero.childlives[" + feat + "]"))) required = true;
    }
  }
  return required;
}

// Undo trades newest first. Keep both alternatives for independent
// exchanges, since two lost prerequisites can mask each other. Undoing
// A -> B requires B to be present, so A and B never coexist by accident.
function lostPrerequisite(exchanges:Exchange[], entries:Entry[], known:Set<string>, explicit:Definition[],
  possible:(check:(facts:Options) => boolean) => boolean, featsOf:(roots:Entry[]) => Set<string>) {
  if (!explicit.length) return;
  // Preserve earned feats no longer visible in an active graph.
  const owned = featsOf(entries);
  const independent = [...known].filter(id => !owned.has(id));
  const alternatives = [{roots:entries,feats:known}];
  for (let i=exchanges.length-1; i>=0; i--) {
    const exchange = exchanges[i]!;
    const count = alternatives.length;
    for (let j=0; j<count; j++) {
      const {roots,feats:after} = alternatives[j]!;
      if (!roots.includes(exchange.replacement)) continue;
      // Re-expand the actual slot, retaining grants with another owner.
      const prior = roots.map(root => root === exchange.replacement ? exchange.original : root);
      const before = featsOf(prior);
      for (const feat of independent) before.add(feat);
      for (const rule of explicit)
        if (possible(facts => dependsOnExchange(rule,facts,before,after) &&
          (after === known || dependsOnExchange(rule,facts,before,known)))) return exchange.level;
      alternatives.push({roots:prior,feats:before});
    }
  }
}

export function advance(build: Build, catalog: Progression, records: Map<string, Definition>, supplied: readonly Entry[] = [],
  lasting?: Lasting, worn = new Set<Entry>(), classic = false) {
  // A later level can reveal a dependency of a supplied feat. Replay
  // with that exchange refused so subsequent choices see the old feat.
  // Each retry settles a same-level ID or one of at most five exchanges.
  const refused = new Map<number,Refusal>();
  const scoreConflicts = new Map<number,ScoreConflict>();
  for (;;) {
    const result = replay(build,catalog,records,supplied,lasting,worn,refused,classic,scoreConflicts);
    if (result === undefined) continue;
    if (!("retry" in result)) return result;
    refused.set(result.retry,result);
    scoreConflicts.clear();
  }
}

function replay(build: Build, catalog: Progression, records: Map<string, Definition>, supplied: readonly Entry[],
  lasting: Lasting | undefined, worn: Set<Entry>, refused: Map<number,Refusal>, classic:boolean, scoreConflicts:Map<number,ScoreConflict>) {
  const exchanges: Exchange[] = [];
  const missingGrants = new Map<string,MissingGrant>();
  for (const entry of supplied) if (entry.permanentFromLevel !== undefined &&
    (!Number.isSafeInteger(entry.permanentFromLevel) || entry.permanentFromLevel < 1))
    throw Error("Invalid permanent start level: " + entry.id);
  const scores = { ...build.scores };
  let permanentScores:Scores = { ...scores };
  let rankBudgetKnown = true;
  const unresolvedRanks = new Set<string>();
  const races = catalog.races ?? {};
  const traits = [...new Set(build.races)].flatMap(id => Object.hasOwn(races,id) ? [races[id]!] : []);
  const racialRanks = traits.reduce((sum, trait) => sum + trait.ranksPerLevel, 0);
  const saves = { svFort: 0, svRef: 0, svWill: 0 };
  const classes: Record<string, number> = Object.create(null);
  const ranks: Record<string, number> = Object.create(null);
  const features: Record<string, number> = Object.create(null);
  const choices: Record<string, string[]> = Object.create(null);
  const classSkills = new Set<string>();
  const outstanding: Choice[] = [];
  const issues: Issue[] = [];
  const missingDefinitions = new Set<string>();
  const missingPermanentDefinitions = new Set<string>();
  function missingPermanent(rule:string) {
    missingDefinitions.add(rule);
    missingPermanentDefinitions.add(rule);
  }
  for (const id of new Set(build.races)) if (!Object.hasOwn(races,id)) {
    missingDefinitions.add(id);
    issues.push({level:1,field:"race",id,message:"No race rules in this progression"});
  }
  const entries: Entry[] = [];
  const awards: RankAward[][] = [];
  // A later instance conflict cannot revoke an already earned feat.
  // Replaying a revised build starts with a fresh history.
  const learned = new Set<string>();
  const suppliedHistory = new Set<string>();
  // A later pick can hide a source, but cannot settle which grants it
  // supplied earlier. Keep uncertainty for the same lifetime as ownership.
  let missingHistory = false;
  const fighterBonuses = new Set<string>();
  const qualifying = new Map<string,Options & {level:number}>();
  const history: { level: number; class: string; classLevel: number; die: number; roll?: number;
    scoreStatus: ScoreStatus; unresolvedScores: Attribute[]; intelligence: number | undefined; ranks: number | undefined; budget: Record<string, number>; unlocks: string[] }[] = [];
  const specializations = new Map<string, Schedule[]>();
  const uncertain = new Map<string, Schedule[]>();
  const unresolvedFeatures = new Set<string>();
  function possibleUnlocks(schedule:Schedule, n:number) {
    for (const [name,at] of Object.entries(schedule)) if (at.includes(n)) unresolvedFeatures.add(name);
  }
  function selection(schedule:Schedule, n:number):Schedule {
    return Object.fromEntries(Object.entries(schedule).map(([name,at]) =>
      [name,at.map(atLevel => atLevel || n)]));
  }
  const weaponTraining: Record<string,number> = {};
  const dice: number[] = [];
  let bab = 0, favoredHP = 0, totalRanks = 0, spentRanks = 0;
  const abilities = Object.keys(catalog.skills) as Attribute[];
  const trained = (id: string) => matches([...classSkills], id);
  function skillTable() {
    const skills: NonNullable<Character["skills"]> = {};
    for (const [id, count] of Object.entries(ranks)) {
      const ability = skillAbility(catalog, id);
      skills[id] = { base: trained(id) ? 3 : 0, ranks: count, ...(ability && { ability }), knowledge: id.startsWith("skKnow") };
    }
    for (const ability of abilities) for (const id of catalog.skills[ability]!) {
      if (!id.endsWith("*")) skills[id] ??= { base: 0, ranks: 0, ability, knowledge: id.startsWith("skKnow") };
    }
    for (const id of unresolvedRanks) {
      const ability = skillAbility(catalog,id);
      if (ability) skills[id] = {base:0,ability,ranksUnresolved:true,knowledge:id.startsWith("skKnow")};
    }
    return skills;
  }
  if (build.levels.length > 20) throw Error("Core advancement ends at 20");
  for (const [index, pick] of build.levels.entries()) {
    const priorRanks = pick.ranks?.length ? {...ranks} : undefined;
    function invalidateStep() {
      // Only ranks earned before the incomplete step are a proven minimum.
      if (priorRanks) for (const skill of pick.ranks!) if (skillAbility(catalog,skill)) {
        unresolvedRanks.add(skill);
        ranks[skill] = priorRanks[skill] ?? 0;
      }
      permanentScores = {};
      rankBudgetKnown = false;
    }
    const level = index + 1;
    const issue = (field: string, id: string, message: string) => issues.push({ level, field, id, message });
    const id = pick.class;
    const spec = Object.hasOwn(catalog.classes, id) && catalog.classes[id];
    if (!spec) {
      missingPermanent(id);
      invalidateStep();
      for (const later of build.levels.slice(index+1))
        for (const skill of later.ranks ?? []) if (skillAbility(catalog,skill)) unresolvedRanks.add(skill);
      issue("class", id, "Missing class definition");
      break;
    }
    const n = classes[id] = (classes[id] ?? 0) + 1;
    const priorInt = permanentScores.aINT === undefined ? undefined : modifier(permanentScores.aINT);
    if (level % 4 === 0) {
      if (pick.increase && Object.hasOwn(scores, pick.increase)) scores[pick.increase]++;
      else outstanding.push({ level, field: "increase", remaining: 1 });
    } else if (pick.increase) issue("increase", pick.increase, "No ability increase at this level");
    bab += Math.floor(n * spec.attack / 4) - Math.floor((n - 1) * spec.attack / 4);
    for (const save of Object.keys(saves) as Save[]) {
      const good = spec.good.includes(save);
      if (good && n === 1) saves[save] += 2;
      if (n % (good ? 2 : 3) === 0) saves[save]++;
    }
    const roll = index === 0 ? spec.die : pick.roll;
    if (roll === undefined) outstanding.push({ level, field: "roll", remaining: 1 });
    else if (!Number.isInteger(roll) || roll < 1 || roll > spec.die) issue("roll", id, "Invalid hit die roll");
    else dice.push(roll);
    const favored = build.favored === id;
    if (favored && !pick.benefit) outstanding.push({ level, field: "benefit", remaining: 1 });
    if (!favored && pick.benefit) issue("benefit", id, "Not the favored class");
    if (favored && pick.benefit === "hp") favoredHP++;
    for (const skill of spec.skills) classSkills.add(skill);
    const present = supplied.filter(e => e.permanentFromLevel === undefined || e.permanentFromLevel <= level);
    const permanent = present.filter(e => e.permanentFromLevel !== undefined);
    const occupied = new Set(entries.map(instanceKey));
    const conflict:ScoreConflict = scoreConflicts.get(level) ?? {reserved:[],rejected:new Set<string>()};
    const circular = "Choice would block a permanent source needed to qualify";
    permanentScores = { ...scores };
    let scoreStatus:ScoreStatus = "calculated";
    if (lasting && permanent.length) {
      const peers = [...present.filter(e => e.permanentFromLevel === undefined),
        ...entries.filter(e => instanceKey(e) !== conflict.released),...conflict.reserved];
      try {
        const adjusted = lasting({ ...build, scores, skills:skillTable(), saves, bab, classes, level }, permanent, peers);
        for (const missing of adjusted.missing) missingPermanent(missing);
        permanentScores = adjusted.scores;
        if (adjusted.errors.length) {
          scoreStatus = "unresolved";
          issue("scores",id,"Permanent calculation incomplete: " + adjusted.errors.join(". "));
        }
      } catch (error) {
        permanentScores = {};
        scoreStatus = "unresolved";
        issue("scores",id,"Cannot determine permanent scores: " + String(error));
      }
    }
    if (missingPermanentDefinitions.size) permanentScores = {};
    const currentInt = permanentScores.aINT === undefined ? undefined : modifier(permanentScores.aINT);
    // An unknown award also leaves later retroactive adjustments and
    // outstanding allocations unknown. Keep choices on the input build.
    let allowance:number | undefined;
    if (rankBudgetKnown && currentInt !== undefined && priorInt !== undefined) {
      const adjustment = (base:number) => Math.max(1,base + currentInt) - Math.max(1,base + priorInt);
      const retroactive = currentInt === priorInt ? 0 : reviseRanks(awards,
        history.map(step => adjustment(catalog.classes[step.class]!.ranks)),level,outstanding);
      const count = Math.max(1,spec.ranks + currentInt);
      awards.push([{level,count}]);
      const award = count + racialRanks + Number(favored && pick.benefit === "rank");
      totalRanks += award + retroactive;
      const available = totalRanks - spentRanks;
      allowance = Math.min(award + Math.max(0,retroactive), Math.max(0,available));
      const requested = pick.ranks ?? [];
      if (available < 0 || requested.length > allowance) issue("ranks", id, "Skill rank budget exceeded");
      let spent = 0;
      for (const skill of requested) {
        if (!skillAbility(catalog, skill)) {
          issue("ranks", skill, "Unknown skill ability");
          continue;
        }
        if ((ranks[skill] ?? 0) >= level) issue("ranks", skill, "A skill cannot have more ranks than Hit Dice");
        else if (spent < allowance) {
          ranks[skill] = (ranks[skill] ?? 0) + 1;
          spent++;
        }
      }
      spentRanks += spent;
      if (spent < allowance) outstanding.push({ level, field: "ranks", remaining: allowance - spent });
    } else {
      rankBudgetKnown = false;
      for (const skill of pick.ranks ?? []) {
        if (!skillAbility(catalog,skill)) issue("ranks",skill,"Unknown skill ability");
        else unresolvedRanks.add(skill);
      }
      for (let i=outstanding.length-1;i>=0;i--) if (outstanding[i]!.field === "ranks") outstanding.splice(i,1);
    }

    const budget: Record<string, number> = Object.create(null);
    const feats = level % 2 + traits.filter(trait => trait.bonusFeats.includes(level)).length;
    if (feats) budget.feat = feats;
    for (const [field, at] of Object.entries(spec.choices)) {
      const available = at.filter(x => x === n).length;
      if (available) budget[field] = (budget[field] ?? 0) + available;
    }
    if (budget.weaponTraining) for (const group of choices.weaponTraining ?? [])
      weaponTraining[group] = weaponTraining[group]! + 1;
    const schools = specializations.get(id) ?? [];
    specializations.set(id, schools);
    const unlocks: string[] = [];
    const unlock = (schedule: Schedule) => {
      for (const [name, at] of Object.entries(schedule)) {
        if (!at.includes(n)) continue;
        features[name] = (features[name] ?? 0) + 1;
        unlocks.push(name);
        const rule = catalog.featureRules?.[name];
        if (rule && features[name] === 1) {
          if (!records.has(rule)) {
            missingPermanent(rule);
            issue("feature",name,"Missing feature rule: " + rule);
          }
          else entries.push({ id: rule, instance: "feature/" + name });
        }
      }
    };
    for (const schedule of [spec.features,...schools]) unlock(schedule);
    for (const schedule of uncertain.get(id) ?? []) possibleUnlocks(schedule,n);
    const context = hero();
    // Filter colliding instances before expanding grants. Otherwise a
    // rejected root can claim a feat's ID and suppress a valid source.
    const ids = new Set<string>(), collisions = new Set<string>();
    for (const item of present) {
      const key = instanceKey(item);
      if (ids.has(key)) collisions.add(key);
      ids.add(key);
    }
    function sources(roots:Entry[], reserve?:string) {
      const projected = reserve ? [...roots,{id:reserve}] : roots;
      const graph = expand(records,roots,[],classes,new Set(),classic);
      const selected = graph.active;
      const reserved = reserve ? expand(records,projected,[],classes,new Set(),classic).active : selected;
      const taken = new Map(projected.map(e => [instanceKey(e),e.id]));
      const available = (e:Entry) => {
        const key = instanceKey(e);
        if (collisions.has(key)) return false;
        const owner = taken.get(key);
        return !owner || owner === e.id;
      };
      const share = (items:Entry[]) => classic || !worn.size ? items :
        shareWornFeats(records,[...items,...roots],worn).filter(e => !roots.includes(e));
      // Start with all hosts so siblings can move together. A grant
      // without a host needs its default ID, displacing any other host
      // there. Each retry removes at least one conflicting assignment.
      let placement = reserved;
      if (!classic && reserved.some(item => item.parent)) {
        const evicted = new Set<string>();
        for (;;) {
          const instances = new Map<string,string>();
          for (const item of share(present.filter(e => available(e) && !evicted.has(instanceKey(e))))) {
            if (records.get(item.id)?.component === "Feat" && !instances.has(item.id))
              instances.set(item.id,instanceKey(item));
          }
          if (!instances.size) break;
          const projectedGraph = expand(records,projected,[],classes,new Set(),false,true,instances);
          const hosts = new Map([...instances].map(([feat,key]) => [key,feat]));
          const count = evicted.size;
          for (const item of projectedGraph.attempted) {
            const host = hosts.get(instanceKey(item));
            if (host && host !== item.id) evicted.add(instanceKey(item));
          }
          if (evicted.size === count) {
            placement = projectedGraph.active;
            break;
          }
        }
      }
      for (const item of placement) taken.set(instanceKey(item),item.id);
      const eligible = present.filter(available);
      // Check grants in a shared instance namespace. A worn parent can
      // conflict with a supplied child ID, or vice versa. Prefer an
      // independent feat to an item granting a duplicate of that feat.
      const shared = share(eligible);
      const group = expand(records,shared,[],classes,new Set(),classic,false);
      let missingOwnership = [...group.missing.values()].some(root => !worn.has(root));
      const supplied = ownedFeats(records,group,shared.filter(e => !worn.has(e)));
      // Replay hidden choices without their covering items. Other items
      // still occupy their slots and may host the choices' grants.
      const hidden = eligible.filter(e => !worn.has(e) && !shared.includes(e));
      for (const id of new Set(hidden.map(e => e.id))) {
        const uncovered = share(eligible.filter(e => !worn.has(e) || e.id !== id));
        const history = expand(records,uncovered,[],classes,new Set(),classic,false);
        if ([...history.missing.values()].some(root => !worn.has(root))) missingOwnership = true;
        supplied.push(...ownedFeats(records,history,hidden.filter(e => e.id === id)));
      }
      const owned = new Set([...suppliedHistory,...supplied]);
      for (const item of selected) if (records.get(item.id)?.component === "Feat") owned.add(item.id);
      const accessible = new Set(owned);
      for (const item of group.active) if (records.get(item.id)?.component === "Feat") accessible.add(item.id);
      return {owned,accessible,supplied,missing:graph.missing,missingOwnership,missingAccess:group.missing.size > 0};
    }
    // An undated source can affect access without invalidating lasting
    // scores. Capture uncertainty at the level that exposed the problem.
    let missingAccess = false;
    const refusalReason = () => missingHistory || missingAccess || missingPermanentDefinitions.size ?
      "Cannot verify exchange with missing grants" : "Cannot replace a prerequisite feat";
    function retry(level:number) {
      return {retry:level,reason:refusalReason(),missing:[...missingGrants.values()]};
    }
    function refresh() {
      const current = sources(entries);
      if (current.missingOwnership) missingHistory = true;
      if (current.missingAccess) missingAccess = true;
      // Only committed choices establish missing grants. Hypothetical
      // ownership checks during a trade must not invalidate the build.
      for (const [entry,root] of current.missing) {
        missingPermanent(entry.id);
        if (!missingGrants.has(entry.id)) missingGrants.set(entry.id,{level,owner:root.id,id:entry.id});
      }
      for (const feat of current.supplied) suppliedHistory.add(feat);
      for (const feat of current.owned) learned.add(feat);
      // All choices at this level share its starting access. A trade
      // explicitly resets the context before processing those choices.
      for (const feat of current.accessible) context.feats.add(feat);
      for (const feat of learned) context.feats.add(feat);
      return current;
    }
    const current = refresh();
    // Every same-level choice uses the facts available after automatic
    // features. Apply failures discovered in those choices together
    // after the selection pass, independent of slot or array order.
    if (missingPermanentDefinitions.size) invalidateStep();
    function rankFacts(open = 0) {
      const missing = new Set(unresolvedRanks);
      return new Proxy({...ranks}, { get: (values, key: string) =>
        missing.has(key) ? undefined : Math.min(level,(values[key] ?? 0)+open) });
    }
    const prerequisiteFacts = () => ({ level, classes, bab, scores:permanentScores, ranks:rankFacts(),
      creatureTypes:build.creatureTypes ?? [], knownTags:build.knownTags ?? [], races:build.races ?? [],
      modifiers:Object.fromEntries(Object.entries(permanentScores).map(([k,v]) => [k,modifier(v)])) });
    // For supplied feats only, also check the upper bounds attainable
    // with unspent ranks and increases. Never allocate those choices.
    const possible = (needed:(facts:Options) => boolean) => {
      if (needed(prerequisiteFacts())) return true;
      const extra = outstanding.filter(c => c.field === "increase").length;
      const benefits = outstanding.filter(c => c.field === "benefit").length;
      // Unknown capacity cannot rule out a dependency. The per-skill
      // Hit Dice cap still bounds this hypothetical check.
      let open = level;
      if (rankBudgetKnown && currentInt !== undefined && permanentScores.aINT !== undefined) {
        const highestInt = modifier(permanentScores.aINT+extra);
        const gain = (base:number) => Math.max(1,base+highestInt) - Math.max(1,base+currentInt);
        const bonus = history.reduce((sum,h) => sum + gain(catalog.classes[h.class]!.ranks),gain(spec.ranks));
        open = Math.max(0,totalRanks-spentRanks+benefits+bonus);
      }
      if (!extra && !open) return false;
      const scores = Object.fromEntries(Object.entries(permanentScores).map(([k,v]) => [k,v+extra]));
      return needed({...prerequisiteFacts(),scores,
        modifiers:Object.fromEntries(Object.entries(scores).map(([k,v]) => [k,modifier(v)])),
        ranks:rankFacts(open)});
    };
    const explicit = () => present.flatMap(entry => {
      const rule = records.get(entry.id);
      return !worn.has(entry) && rule?.component === "Feat" && rule.requirements.length &&
        suppliedHistory.has(entry.id) && !qualifying.has(entry.id) ? [rule] : [];
    });
    // Save the qualifying facts before adding the selected feat. Later
    // increases, penalties and newly learned alternatives cannot change
    // which prerequisites this character used at the time.
    function remember(feat:string, available:Set<string>) {
      if (!records.get(feat)?.requirements.length) return;
      qualifying.set(feat,{...prerequisiteFacts(),classes:{...classes},
        hero:{...hero(),feats:new Set(available)}});
    }
    // Core Fighter, Bonus Feats. Validate the exchange before consuming
    // the old choice. A Combat Trick never supplies a fighter bonus slot.
    if (pick.replaceCombatFeat) {
      const {from,to} = pick.replaceCombatFeat;
      const reject = (reason:string) => issue("replaceCombatFeat",to,reason);
      const rule = records.get(to);
      if (rule?.component !== "Feat") missingDefinitions.add(to);
      if (conflict.rejected.has(to)) reject(circular);
      else if (id !== "Fighter" || n % 4 || !fighterBonuses.has(from))
        reject("A prior fighter bonus feat is required at fighter level 4, 8, 12, 16 or 20");
      else if (!rule || rule.component !== "Feat" || rule.tags.includes("Helper.Helper") ||
        learned.has(to) || !catalog.featCategories?.combatFeat?.includes(to))
        reject("Replacement must be an eligible new combat feat");
      else {
        const old = entries.find(entry => entry.id === from && !entry.instance)!;
        const remaining = entries.filter(entry => entry !== old);
        // The replacement reserves its instance but cannot supply its
        // own prerequisites. Removing the old pick can free another source.
        const retained = sources(remaining,to);
        const lost = new Set([...current.owned].filter(key => !retained.owned.has(key)));
        const candidate = hero();
        for (const key of retained.accessible) candidate.feats.add(key);
        for (const key of learned) if (!lost.has(key)) candidate.feats.add(key);
        const selected = [...candidate.feats].flatMap(key => {
          const facts = qualifying.get(key);
          if (!facts?.hero) return [];
          const before = new Set([...facts.hero.feats].filter(feat => context.feats.has(feat)));
          return [{rule:records.get(key)!,facts,before}];
        });
        const reliesOnOld = (known:Set<string>) => selected.some(({rule,facts,before}) => {
          const after = new Set([...before].filter(feat => known.has(feat)));
          return dependsOnExchange(rule,facts,before,after,true);
        });
        const reasons = requirements(rule,{...prerequisiteFacts(),hero:candidate},ranks);
        // The replacement cannot qualify itself. For other feats check
        // what remains after its grants, just as at later levels.
        const replacement = {id:to};
        function breaksPrerequisite() {
          const projected = sources([...remaining,replacement]);
          if (projected.missingAccess) missingAccess = true;
          const after = new Set(projected.accessible);
          for (const key of learned) if (!lost.has(key)) after.add(key);
          if (!reliesOnOld(after) && !explicit().some(rule =>
            possible(facts => dependsOnExchange(rule,facts,context.feats,after)))) return false;
          for (const [entry,root] of projected.missing) if (root === replacement) {
            missingPermanent(entry.id);
            issue("grants",to,"Missing definition: " + entry.id);
          }
          return true;
        }
        if (retained.owned.has(to)) reject("Replacement must be an eligible new combat feat");
        else if (refused.has(level)) reject(refused.get(level)!.reason);
        else if (reasons.length) reasons.forEach(reject);
        else if (breaksPrerequisite()) reject(refusalReason());
        else {
          qualifying.delete(from);
          remember(to,candidate.feats);
          entries[entries.indexOf(old)] = replacement;
          choices.combatFeat![choices.combatFeat!.indexOf(from)] = to;
          fighterBonuses.delete(from);
          fighterBonuses.add(to);
          for (const key of lost) learned.delete(key);
          context.feats.clear();
          exchanges.push({level,original:old,replacement,lost});
          refresh();
        }
      }
    }
    const accepted: Record<string, number> = Object.create(null);
    // A talent can open a feat slot at this same level.
    const order = (field:string) => field === "feat" ? 1 : field.endsWith("Feat") ? 2 : 0;
    const selections = Object.entries(pick.choices ?? {}).sort(([a],[b]) =>
      order(a)-order(b) || (a < b ? -1 : 1));
    // Re-test prerequisites after each pass that unlocked a feat. This
    // lets either the general or bonus slot supply the prerequisite.
    let pending = selections.flatMap(([field, ids]) => ids.map((selectedId,slot) => ({ field, selectedId, slot })));
    while (pending.length) {
      const deferred: typeof pending = [];
      const unmet: Issue[] = [];
      for (const choice of pending) {
        const { field, selectedId, slot } = choice;
        // A slot error does not establish whether the definition exists.
        const isFeat = field === "feat" || field.endsWith("Feat");
        const options = Object.hasOwn(catalog.options,field) ? catalog.options[field] : undefined;
        const specificWeapon = field === "weaponMastery" && Object.hasOwn(build.weapons ?? {},selectedId);
        const knownOption = specificWeapon || Object.hasOwn(options ?? {},selectedId);
        const needs = catalog.optionRequirements?.[field]?.[selectedId];
        const grant = catalog.featureRules?.[selectedId];
        const missingGrant = needs?.requiresRule && (!grant || !records.has(grant));
        if (missingGrant || (isFeat && records.get(selectedId)?.component !== "Feat") ||
          ((!isFeat || options) && !knownOption))
          missingDefinitions.add(selectedId);
        const allowed = budget[field] ?? 0;
        if (slot >= allowed) {
          issue(field, selectedId, "No choice available at this level");
          continue;
        }
        if (!options && !isFeat) {
          issue(field, selectedId, "Missing option definitions");
          continue;
        }
        if (options) {
          if (!knownOption || choices[field]?.includes(selectedId)) {
            issue(field, selectedId, "Unknown or duplicate option");
            continue;
          }
          const selected = selection(options[selectedId] ?? {},n);
          const required = needs?.intelligence;
          const prerequisite = needs?.feature;
          const absent = prerequisite && !features[prerequisite];
          const ineligible = (needs?.level ?? 1) > n || (absent && !unresolvedFeatures.has(prerequisite)) ||
            (required !== undefined && permanentScores.aINT !== undefined && permanentScores.aINT < required);
          if (ineligible || absent || (required !== undefined && permanentScores.aINT === undefined) || (missingGrant && !grant)) {
            if (!ineligible) {
              uncertain.set(id,[...uncertain.get(id) ?? [],selected]);
              possibleUnlocks(selected,n);
            }
            issue(field,selectedId,missingGrant && !grant ? "Missing rule for granted feat" :
              ineligible ? "Option prerequisites not met" : "Unresolved option prerequisites");
            continue;
          }
          if (field === "weaponTraining") weaponTraining[selectedId] = 1;
          const extra = catalog.optionSlots?.[field]?.[selectedId];
          if (extra) budget[extra] = (budget[extra] ?? 0) + 1;
          schools.push(selected);
          unlock(selected);
          refresh();
        }
        if (isFeat) {
          const rule = records.get(selectedId);
          if (conflict.rejected.has(selectedId)) {
            issue(field,selectedId,circular);
            continue;
          }
          if (!rule || rule.component !== "Feat" || rule.tags.includes("Helper.Helper") || learned.has(selectedId)) {
            issue(field, selectedId, "Missing, automatic or duplicate feat");
            continue;
          }
          if (field !== "feat" && !catalog.featCategories?.[field]?.includes(selectedId)) {
            issue(field, selectedId, "Feat is not eligible for this bonus slot");
            continue;
          }
          const reasons = requirements(rule, { ...prerequisiteFacts(), hero:context },ranks);
          if (reasons.length) {
            deferred.push(choice);
            for (const message of reasons) unmet.push({ level, field, id: selectedId, message });
            continue;
          }
          remember(selectedId,context.feats);
          entries.push({ id: selectedId });
          if (id === "Fighter" && field === "combatFeat") fighterBonuses.add(selectedId);
          refresh();
        }
        accepted[field] = (accepted[field] ?? 0) + 1;
        (choices[field] ??= []).push(selectedId);
      }
      if (deferred.length === pending.length) {
        issues.push(...unmet);
        break;
      }
      pending = deferred;
    }
    // A newly accepted choice can occupy a dated source's instance
    // after its scores were used. Reserve each such key once and replay
    // from the original inputs, including the choices at this level.
    if (lasting && permanent.length) {
      const {reserved,rejected} = conflict;
      const exchange = exchanges.at(-1);
      const last = reserved.at(-1);
      if (conflict.released) occupied.delete(conflict.released);
      if (exchange?.level === level) {
        const freed = instanceKey(exchange.original);
        if (!conflict.released) {
          // Remember the accepted trade even if its old ID was unused.
          // Only a newly available source needs an immediate replay.
          conflict.released = freed;
          if (permanent.some(e => instanceKey(e) === freed)) {
            scoreConflicts.set(level,conflict);
            return;
          }
        }
      } else if (conflict.released) {
        // The exchange precedes ordinary picks at this level.
        if (last && !last.instance) {
          if (last.id === pick.replaceCombatFeat?.to) delete conflict.released;
          rejected.add(last.id);
          reserved.pop();
          return;
        }
        // A generated feature cannot be dropped. If the old instance
        // was unused, retain the actual failed requirement from this pass.
        const freed = conflict.released;
        delete conflict.released;
        if (pick.replaceCombatFeat && permanent.some(e => instanceKey(e) === freed)) {
          rejected.add(pick.replaceCombatFeat.to);
          return;
        }
      }
      // A feat cannot qualify using the very instance it displaces.
      // Drop that choice and release its reservation before awarding
      // ranks. Generated feature instances are not selectable feats.
      if (last && !last.instance && reserved.some(e => !e.instance && !entries.some(p => instanceKey(p) === e.id))) {
        rejected.add(last.id);
        reserved.pop();
        return;
      }
      for (const entry of reserved) occupied.add(instanceKey(entry));
      // Reserve one at a time in advancement order. Ordinary feat
      // choices use stable ID order so a circular choice cannot reject peers.
      const priority = (e:Entry) => e.instance ? 0 : e === exchange?.replacement ? 1 : 2;
      const added = entries.filter(e => !occupied.has(instanceKey(e)) &&
        permanent.some(p => instanceKey(p) === instanceKey(e)))
        .sort((a,b) => priority(a)-priority(b) || (a.id < b.id ? -1 : 1))[0];
      if (added) {
        scoreConflicts.set(level,{...conflict,reserved:[...reserved,added]});
        return;
      }
    }
    // Refusing a trade can remove a later choice that exposed a missing
    // grant. Preserve that evidence from its original level onward.
    for (const {missing} of refused.values()) for (const grant of missing) {
      if (grant.level !== level || missingPermanentDefinitions.has(grant.id)) continue;
      missingPermanent(grant.id);
      issue("grants",grant.owner,"Missing definition: " + grant.id);
    }
    // Final validation uses the resulting facts, including failures
    // discovered during selection. No later level is needed to see them.
    if (missingPermanentDefinitions.size) {
      invalidateStep();
      scoreStatus = "unresolved";
      allowance = undefined;
    }
    if (exchanges.length && present.length) {
      // Choices share starting access, but a trade must still preserve
      // prerequisites after all picks have claimed their instances.
      const known = new Set([...learned,...sources(entries).accessible]);
      // A later choice or dated entry can displace the last item
      // preserving a traded prerequisite, even for the replacement.
      for (const [key,facts] of qualifying) {
        if (!facts.hero || !known.has(key)) continue;
        const after = new Set([...facts.hero.feats].filter(feat => known.has(feat)));
        const before = new Set(after);
        for (let i=exchanges.length-1; i>=0; i--) {
          const exchange = exchanges[i]!;
          if (exchange.level < facts.level) break;
          for (const feat of exchange.lost) if (facts.hero.feats.has(feat)) before.add(feat);
          if (dependsOnExchange(records.get(key)!,facts,before,after,true)) return retry(exchange.level);
        }
      }
      const invalid = lostPrerequisite(exchanges,entries,known,explicit(),possible,roots => sources(roots).accessible);
      if (invalid !== undefined) return retry(invalid);
    }
    for (const [field, slots] of Object.entries(budget)) {
      const remaining = slots - (accepted[field] ?? 0);
      if (remaining > 0) outstanding.push({ level, field, remaining });
    }
    const unresolvedScores = (Object.keys(scores) as Attribute[]).filter(key => permanentScores[key] === undefined);
    history.push({ level, class: id, classLevel: n, die: spec.die, ...(roll !== undefined && { roll }),
      scoreStatus, unresolvedScores, intelligence: permanentScores.aINT, ranks: allowance, budget, unlocks });
  }
  if (!rankBudgetKnown)
    for (let i=outstanding.length-1;i>=0;i--) if (outstanding[i]!.field === "ranks") outstanding.splice(i,1);
  const skills = skillTable();
  const level = history.length;
  // After a missing class, bound possible unlocks from the remaining
  // class levels and their actual selections. Never grant these features.
  const counts = new Map(Object.entries(classes));
  for (const step of build.levels.slice(level)) {
    const id = step.class;
    if (!Object.hasOwn(catalog.classes,id)) continue;
    const spec = catalog.classes[id]!;
    const n = (counts.get(id) ?? 0) + 1;
    counts.set(id,n);
    const schedules = uncertain.get(id) ?? [];
    for (const [field,at] of Object.entries(spec.choices)) {
      const options = Object.hasOwn(catalog.options,field) && catalog.options[field];
      if (!options || !Object.hasOwn(step.choices ?? {},field)) continue;
      for (const choice of step.choices![field]!.slice(0,at.filter(v => v === n).length)) {
        if (!Object.hasOwn(options,choice)) continue;
        const needs = catalog.optionRequirements?.[field]?.[choice];
        if ((needs?.level ?? 1) <= n) schedules.push(selection(options[choice]!,n));
      }
    }
    uncertain.set(id,schedules);
    for (const schedule of [spec.features,...specializations.get(id) ?? [],...schedules]) possibleUnlocks(schedule,n);
  }
  for (const name of Object.keys(features)) unresolvedFeatures.delete(name);
  const con = permanentScores.aCON;
  const hp = con !== undefined && dice.length === build.levels.length
    ? dice.reduce((sum, roll) => sum + Math.max(1, roll + modifier(con)), favoredHP) : undefined;
  const { levels: _levels, favored: _favored, featSwitches, ...facts } = build;
  // Switches are current play state. Keep them out of prerequisite
  // replay and attach them only to accepted level choices.
  for (const [id,on] of Object.entries(featSwitches ?? {})) {
    const entry = entries.find(e => e.instance === undefined && e.id === id);
    const toggle = records.get(id)?.tags.includes("User.Activation") && typeof on === "boolean";
    if (!entry && toggle && build.levels.slice(level).some(step => step.replaceCombatFeat?.to === id ||
      Object.entries(step.choices ?? {}).some(([field,ids]) => (field === "feat" || field.endsWith("Feat")) && ids.includes(id))))
      continue;
    if (!entry || !toggle)
      issues.push({level,field:"featSwitches",id,message:"Expected a learned toggle feat and a Boolean switch"});
    else if (on) entry.fields = {abilActive:1};
  }
  const initiative = catalog.initiativeFeature;
  const bonus = initiative && features[initiative.name] && !catalog.featureRules?.[initiative.name]
    ? { id:initiative.name,amount:Math.max(initiative.minimum, Math.floor((classes[initiative.class] ?? 0) / initiative.divisor)) }
    : undefined;
  const character: Character = { ...facts, scores, level, bab, saves, skills, classes, speed: build.speed, weaponTraining,
    ...(choices.weaponMastery?.[0] && { weaponMastery: choices.weaponMastery[0] }),
    initiative:0, ...(bonus && { initiativeFeature:bonus }), races: build.races ?? [] };
  const scoreStatus:ScoreStatus = missingPermanentDefinitions.size || history.some(h => h.scoreStatus === "unresolved")
    ? "unresolved" : "calculated";
  return { character, entries, permanentScores, scoreStatus, missingDefinitions:[...missingDefinitions],
    missingPermanentDefinitions:[...missingPermanentDefinitions], unresolvedFeatures:[...unresolvedFeatures],
    unresolvedRanks:[...unresolvedRanks], history, classes, hitDice: level, bab, attacks: attacks(bab), saves,
    ...(hp !== undefined && { hp }), favoredHP, ranks: rankBudgetKnown ? totalRanks : undefined, features, choices, outstanding, issues };
}
