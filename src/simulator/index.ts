import { expand, key } from "./grants";
import type { RulePackage } from "./catalog";
import { combine, evaluator, RuleFailure, type Change, type Character, type Entry } from "./pathfinder";

export type { RulePackage, Character, Entry };
export type Diagnostic = { instance: string; id: string; field: string; message: string };
export type Imported = { value: number; includes: readonly string[] };
export type Resource = { id: string; maximum: number; spent: number; recovery?: "rest" };
export type Control = { instance: string; pool: string; cost: number };
export type Request = {
  character: Character;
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
  const competing = new Map<string, Change>();
  const sources = changes.filter(change => fields.includes(change.target));
  for (const source of sources) {
    const { field, amount } = source;
    if (["Bonus", "Penalty", "ModCirc"].includes(field)) continue;
    const previous = competing.get(field);
    if (combine(field, previous?.amount ?? 0, amount) === amount &&
        (!previous || amount !== previous.amount || source.instance < previous.instance))
      competing.set(field, source);
  }
  return sources.map(source => {
    const winner = competing.get(source.field);
    if (!winner || winner === source) return { ...source, applied: source.amount };
    return { ...source, applied: 0, suppressedBy: winner.instance,
      reason: `${source.field} does not stack. ${winner.name} supplies ${winner.amount}.` };
  }).sort((a, b) => a.instance < b.instance ? -1 : a.instance > b.instance ? 1 : 0);
}

// The test adapter retains its historical defaults. Public results only
// claim a final total when all of its required base facts were supplied.
function missing(character: Character, field: string) {
  const linked: Record<string, string> = {
    ac: "aDEX", touch: "aDEX", flatFooted: "aDEX", Initiative: "aDEX",
    svRef: "aDEX", svWill: "aWIS", svFort: "aCON",
  };
  const ability = linked[field] ?? character.skills?.[field]?.ability;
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
  function evaluate({ character, entries, imported, resources = [], controls = [] }: Request) {
    const diagnostics: Diagnostic[] = [];
    const graph = expand(records, entries, diagnostics);
    let active = graph.active;
    let result;
    for (;;) {
      try {
        result = run(character, ...active);
        break;
      } catch (error) {
        if (!(error instanceof RuleFailure)) throw error;
        const { entry } = error;
        diagnostics.push({ id: entry.id, instance: key(entry), field: "evaluation", message: error.message });
        graph.blocked.add(key(entry));
        active = active.filter(other => key(other) !== key(entry));
      }
    }
    const { hero, changes, notes, scores, modifiers, weapons } = result;
    const totals: Record<string, Total> = {};
    for (const [field, value] of Object.entries(result.totals)) {
      const relevant = field === "touch"
        ? changes.filter(c => c.field !== "tACArmor" && c.field !== "tACShield") : changes;
      const sources = explain(relevant, targets(character, field));
      const required = missing(character, field);
      if (required && !Object.hasOwn(imported ?? {}, field)) {
        diagnostics.push({ instance: "character", id: required, field, message: "Missing base fact: " + required });
        totals[field] = { status: "unresolved", sources };
      } else totals[field] = { status: "calculated", value, sources };
    }
    for (const [field, saved] of Object.entries(imported ?? {})) {
      const sources = totals[field]?.sources ?? [];
      const expired = saved.includes.filter(id => !active.some(entry => key(entry) === id &&
        result.entries[id]?.pIsOn !== 0));
      const added = sources.filter(source => !saved.includes.includes(source.instance));
      if (!expired.length && !added.length) {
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
    return { grants: graph.grants, blocked: [...graph.blocked], revision: catalog.revision,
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
  return { evaluate, resolve };
}
