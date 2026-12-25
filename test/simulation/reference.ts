import type { Action, Amount, PickRef, Predicate } from "type20/pf1";

// Independent arithmetic for accepted skill and save rules. No XML, native
// field names for bonus types, compiler analysis, scheduling or simulator calls.
type Check = { base: number; knowledge?: boolean };
type Trial = {
  checks: Record<string, Check>;
  counter?: number;
  enabled?: boolean;
};
type Contribution = { target: string; type: string; value: number };

export function reference(effects: readonly Action[], trial: Trial) {
  const direct = new Map<string, number>();
  const contributions: Contribution[] = [];
  const groups = ["svAll", "AllSkills", "AllKnow"];
  function id(pick: PickRef) {
    if (pick.kind !== "fixed" || !(groups.includes(pick.id) || Object.hasOwn(trial.checks, pick.id)))
      throw Error("Reference requires a fixed save or skill in the trial");
    return pick.id;
  }
  const current = (target: string) => direct.get(target) ?? 0;
  function amount(n: Amount): number {
    if (typeof n === "number") return n;
    switch (n.kind) {
      case "counter":
        if (trial.counter === undefined) throw Error("Missing reference counter");
        return trial.counter;
      case "bonusOf": return current(id(n.stat.target));
      case "plus": return amount(n.left) + amount(n.right);
      case "minus": return amount(n.left) - amount(n.right);
      case "times": return amount(n.left) * amount(n.right);
      case "quotient": return Math.floor(amount(n.value) / n.divisor);
      case "minimum": return Math.min(amount(n.left), amount(n.right));
      case "maximum": return Math.max(amount(n.left), amount(n.right));
      default: throw Error("Unsupported reference amount: " + n.kind);
    }
  }
  function condition(p: Predicate): boolean {
    if (p.kind === "all") return p.terms.every(condition);
    if (p.kind === "any") return p.terms.some(condition);
    if (p.kind !== "compare") throw Error("Unsupported reference test: " + p.kind);
    const a = amount(p.left), b = amount(p.right);
    switch (p.op) {
      case "above": return a > b;
      case "below": return a < b;
      case "equal": return a === b;
      case "atLeast": return a >= b;
    }
  }
  function apply(action: Action) {
    if (action.kind === "ordered") return action.effects.forEach(apply);
    if (action.kind === "when") {
      if (condition(action.test)) block(action.effects);
      return;
    }
    if (action.kind === "bonus") {
      const value = amount(action.amount), type = action.bonusType;
      if (value > 0 || type === "luck" || type === "morale")
        contributions.push({ target: id(action.target), type, value });
      return;
    }
    if (!("stat" in action)) throw Error("Unsupported reference effect: " + action.kind);
    const key = id(action.stat.target), n = amount(action.amount), before = current(key);
    switch (action.kind) {
      case "add": direct.set(key, before + n); break;
      case "set": direct.set(key, n); break;
      case "multiply": direct.set(key, before * n); break;
      case "capAt": direct.set(key, Math.min(before, n)); break;
      case "floorAt": direct.set(key, Math.max(before, n)); break;
    }
  }
  function block(actions: readonly Action[]) {
    // Standalone bounds apply after all contributions, including those
    // outside their guard. Explicit sequence steps run immediately.
    const floors: Action[] = [], caps: Action[] = [];
    function visit(action: Action) {
      if (action.kind === "floorAt") floors.push(action);
      else if (action.kind === "capAt") caps.push(action);
      else if (action.kind === "when") {
        if (condition(action.test)) action.effects.forEach(visit);
      } else apply(action);
    }
    actions.forEach(visit);
    floors.forEach(apply);
    caps.forEach(apply);
  }
  if (trial.enabled !== false) block(effects);
  const totals: Record<string, number> = {};
  const fields: Record<string, number> = {};
  for (const [key, check] of Object.entries(trial.checks)) {
    const sources = [key, key.startsWith("sv") ? "svAll" : "AllSkills"];
    if (check.knowledge) sources.push("AllKnow");
    const included = contributions.filter(c => sources.includes(c.target));
    let typed = 0;
    for (const type of new Set(included.map(c => c.type))) {
      const values = included.filter(c => c.type === type).map(c => c.value);
      typed += type === "circumstance" ? values.reduce((a, b) => a + b, 0)
        : Math.max(0, ...values) + Math.min(0, ...values);
    }
    fields[key] = sources.reduce((sum, source) => sum + current(source), 0);
    totals[key] = check.base + fields[key] + typed;
  }
  return { fields, totals };
}
