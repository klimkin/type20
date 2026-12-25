// Work from the generated scenario, before the DSL constructs any actions.
export type Trial = { will: number; stealth: number; value: number };
type Contribution = {
  target: "will" | "reflex" | "saves" | "skills" | "stealth";
  type: string;
  threshold: number | null;
  offset: number;
};
type Operation = {
  kind: "add" | "set" | "multiply" | "cap" | "floor" | "copy" | "conditional";
  amount: number;
  threshold: number;
};

export function contributions({ will, stealth, value }: Trial, parts: readonly Contribution[]) {
  function check(base: number, ...targets: Contribution["target"][]) {
    const active = parts.filter(p => targets.includes(p.target) && (p.threshold === null || value >= p.threshold));
    const amounts = (type: string) => active.filter(p => p.type === type).map(p => value + p.offset);
    const field = amounts("plain").reduce((sum, n) => sum + n, 0);
    let total = base + field;
    for (const type of new Set(active.map(p => p.type))) {
      if (type === "plain") continue;
      const values = amounts(type);
      if (type === "circumstance") total += values.reduce((sum, n) => sum + Math.max(0, n), 0);
      else total += Math.max(0, ...values);
      if (type === "luck" || type === "morale") total += Math.min(0, ...values);
    }
    return { field, total };
  }
  return {
    svWill: check(will, "will", "saves"), svRef: check(0, "reflex", "saves"),
    svFort: check(0, "saves"), skStealth: check(stealth, "stealth", "skills"),
  };
}

export function sequence({ will, stealth, value }: Trial, steps: readonly Operation[]) {
  let bonus = 0, copied = 0, reflex = 0;
  for (const { kind, amount, threshold } of steps) {
    switch (kind) {
      case "add": bonus += value + amount; break;
      case "set": bonus = amount; break;
      case "multiply": bonus = bonus * amount + 0; break; // Normalize negative zero.
      case "cap": bonus = Math.min(bonus, Math.max(value, amount)); break;
      case "floor": bonus = Math.max(bonus, Math.min(value, amount)); break;
      case "copy": copied += Math.floor(bonus / 2); break;
      case "conditional": if (bonus >= threshold) reflex += amount; break;
    }
  }
  return {
    svWill: { field: copied, total: will + copied }, svRef: { field: reflex, total: reflex },
    svFort: { field: 0, total: 0 }, skStealth: { field: bonus, total: stealth + bonus },
  };
}
