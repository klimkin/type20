import { advance, modifier, requirements, type Build, type Attribute } from "./advancement";
export type { Build, Level, Progression, Attribute } from "./advancement";
import { expand, key } from "./grants";
import type { RulePackage } from "./catalog";
import { combine, evaluator, RuleFailure, type Change, type Character, type Entry } from "./pathfinder";

export type { RulePackage, Character, Entry };
export type Diagnostic = { instance: string; id: string; field: string; message: string };
export type Imported = { value: number; includes: readonly string[] };
export type Resource = { id: string; maximum: number; spent: number; recovery?: "rest" };
export type Control = { instance: string; pool: string; cost: number };
export type Request = ({ character: Character; build?: never } | { build: Build; character?: never }) & {
  compatibility?: "pathfinder" | "heroLab";
  entries: readonly Entry[];
  imported?: Readonly<Record<string, Imported>>;
  resources?: readonly Resource[];
  controls?: readonly Control[];
};
export type Contribution = Change & { applied: number; suppressedBy?: string; reason?: string };
export type Total = {
  status: "calculated" | "imported" | "unresolved";
  value?: number;
  lastKnown?: number;
  sources: Contribution[];
};

function targets(character: Character, field: string) {
  if (field === "ac" || field === "flatFooted" || field === "touch")
    return ["ArmorClass", ...(field === "touch" ? [] : ["mNatural"]), ...(field === "flatFooted" ? [] : ["tACDodge"])];
  if (field === "speed") return ["Speed", "tSpeed"];
  if (field === "concentration") return ["tConcCheck"];
  if (["svFort", "svRef", "svWill"].includes(field)) return [field, "svAll"];
  const skill = character.skills?.[field];
  if (skill) return [field, "AllSkills", ...skill.knowledge ? ["AllKnow"] : []];
  return [field];
}

function explain(changes: Change[], fields: string[]): Contribution[] {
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

// The test adapter retains its historical defaults. Public results only
// claim a final total when all of its required base facts were supplied.
function linkedAbility(character: Character, field: string) {
  const linked: Record<string, string> = {
    ac: "aDEX", touch: "aDEX", flatFooted: "aDEX", Initiative: "aDEX",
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

// A failed script may already have written to the sheet. Replay from a
// fresh character without that instance rather than returning partial writes.
export function createSimulator(catalog: RulePackage) {
  const run = evaluator(catalog, true);
  const records = new Map(catalog.definitions.map(rule => [rule.id, rule]));
  function evaluate(request: Request) {
    const { imported, resources = [], controls = [], build } = request;
    if (build && !catalog.progression) throw Error("Package has no advancement rules");
    const advancement = build && advance(build, catalog.progression!, records);
    const character = advancement?.character ?? request.character!;
    const entries = [...request.entries, ...advancement?.entries ?? []];
    const diagnostics: Diagnostic[] = [];
    const failed = new Set<string>();
    const unknown = new Set<string>();
    let graph, result;
    for (;;) {
      const errors: Diagnostic[] = [];
      graph = expand(records, entries, errors, character.classes, failed, request.compatibility === "heroLab");
      try {
        result = run(character, ...graph.active);
        diagnostics.push(...errors);
        break;
      } catch (error) {
        if (!(error instanceof RuleFailure)) throw error;
        const { entry } = error;
        diagnostics.push({ id: entry.id, instance: key(entry), field: "evaluation", message: error.message });
        for (const target of error.targets) unknown.add(target);
        failed.add(key(entry));
      }
    }
    const { active } = graph;
    const { hero, changes, notes, scores, modifiers, weapons } = result;
    const totals: Record<string, Total> = {};
    for (const [field, value] of Object.entries(result.totals)) {
      const relevant = field === "touch"
        ? changes.filter(c => c.field !== "tACArmor" && c.field !== "tACShield") : changes;
      const related = targets(character, field);
      const sources = explain(relevant, related);
      const ability = linkedAbility(character, field);
      if (ability) {
        related.push(ability);
        let score = character.scores?.[ability];
        const apply = (n: number) => field === "flatFooted" ? Math.min(0, modifier(n)) : modifier(n);
        for (const source of explain(changes, [ability])) {
          const next = score === undefined ? undefined : score + source.applied;
          sources.push({ ...source, applied: score === undefined || next === undefined ? 0 : apply(next) - apply(score) });
          score = next;
        }
      }
      const required = missing(character, field) ?? related.find(id => unknown.has(id));
      if (required && !Object.hasOwn(imported ?? {}, field)) {
        diagnostics.push({ instance: "character", id: required, field, message: "Missing base fact: " + required });
        totals[field] = { status: "unresolved", sources };
      } else totals[field] = { status: "calculated", value, sources };
    }
    for (const [field, saved] of Object.entries(imported ?? {})) {
      const sources = totals[field]?.sources ?? [];
      const expired = saved.includes.filter(id => !active.some(entry => {
        if (key(entry) !== id) return false;
        const fields = result.entries[id]!;
        const definition = records.get(entry.id)!;
        const activation = definition.events.some(event => event.body.includes("field[abilActive]"));
        return fields.pIsOn !== 0 && fields.gIsEquip !== 0 && (!activation || fields.abilActive !== 0);
      }));
      const added = sources.filter(source => !saved.includes.includes(source.instance));
      const uncertain = [...targets(character, field), linkedAbility(character, field)].some(id => id && unknown.has(id));
      if (!expired.length && !added.length && !uncertain) {
        totals[field] = { status: "imported", value: saved.value, sources: [] };
        continue;
      }
      totals[field] = { status: "unresolved", lastKnown: saved.value, sources: [] };
      for (const instance of new Set([...expired, ...added.map(source => source.instance)]))
        diagnostics.push({ instance, id: entries.find(entry => key(entry) === instance)?.id ?? instance,
          field, message: "Effect changed. Recalculation requires the original breakdown." });
    }
    const pools = new Map<string, Resource>();
    const invalid = new Set<string>();
    for (const pool of resources) {
      const { id, maximum, spent } = pool;
      if (pools.has(id) || !Number.isSafeInteger(maximum) || !Number.isSafeInteger(spent) || spent < 0 || spent > maximum) {
        invalid.add(id);
        diagnostics.push({ id, instance: id, field: "pool", message: "Invalid or duplicate pool" });
      }
      pools.set(id, pool);
    }
    const actions = controls.map(control => {
      const { instance, pool, cost } = control;
      const resource = pools.get(pool);
      const remaining = resource ? resource.maximum - resource.spent : 0;
      const reasons: string[] = [];
      if (graph.blocked.has(instance) || !Object.hasOwn(result.entries, instance)) reasons.push("Unavailable source");
      if (!resource || invalid.has(pool)) reasons.push("Missing or invalid pool");
      if (!Number.isSafeInteger(cost) || cost < 1) reasons.push("Invalid cost");
      if (controls.filter(other => other.instance === instance).length > 1) reasons.push("Ambiguous control");
      return { ...control, remaining, reasons, available: !reasons.length && remaining >= cost };
    });
    for (const id of Object.keys(scores)) if (!Object.hasOwn(character.scores ?? {}, id)) {
      delete scores[id];
      delete modifiers[id];
    }
    return { ...(advancement && { advancement }), grants: graph.grants, blocked: [...graph.blocked], revision: catalog.revision,
      fields: { ...hero.sheet }, totals, scores, modifiers, weapons, entries: result.entries, notes, diagnostics, actions };
  }
  function resolve(request: Request, instance: string, operation: "spend" | "restore" = "spend") {
    const action = evaluate(request).actions.find(control => control.instance === instance);
    if (!action) return { reasons: ["Unknown control"] };
    if (action.reasons.length) return { reasons: action.reasons };
    const pool = request.resources!.find(resource => resource.id === action.pool)!;
    const after = pool.spent + (operation === "spend" ? action.cost : -action.cost);
    if (after < 0 || after > pool.maximum) return { reasons: ["Outside pool limits"] };
    return { reasons: [], change: { instance, pool: pool.id, before: pool.spent, after } };
  }
  function preview(request: Request, build: Build) {
    const { character: _original, ...facts } = request;
    const proposed = evaluate({ ...facts, build });
    return { proposed, issues: proposed.advancement!.issues, outstanding: proposed.advancement!.outstanding };
  }
  function metamagic(request: Request, id: string, caster: string, tags: string[] = []) {
    const power = records.get(id);
    if (!power || power.component !== "Metamagic") return { reasons: ["Missing metamagic definition"] };
    const { entries } = evaluate(request);
    const reasons = requirements(power, { tags, carrierTags: ["SpellType." + caster] });
    for (const tag of power.tags) if (tag.startsWith("MMPrereq.")) {
      const required = tag.slice("MMPrereq.".length);
      if (!Object.values(entries).some(pick => pick.id === required)) reasons.push("Requires " + required);
    }
    return { reasons, slotIncrease: Number(power.defaults.mmLevel) };
  }
  return { evaluate, resolve, preview, metamagic };
}
