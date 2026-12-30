// Durations only. The caller supplies elapsed six-second ticks, stable
// application IDs and target IDs. Inspection never advances the session.
export type Effect = {
  instance: string;
  id: string;
  targets: readonly string[];
  remaining?: number;
  concentration?: string;
  rule?: string;
  restriction?: "staggered";
};
export type Cost = { kind: "slot" | "bond" | "wand" | "scroll" | "channel" | "domain"; source: string; id: string };
export type Pending = {
  instance: string;
  remaining: number;
  costs: readonly Cost[];
  effects: readonly Effect[];
};
export type Timeline = { effects: readonly Effect[]; pending?: Pending };

export function applyEffects(existing: readonly Effect[], incoming: readonly Effect[]) {
  const kept: Effect[] = [];
  for (const effect of existing) {
    const targets = effect.targets.filter(target => !incoming.some(next =>
      next.id === effect.id && next.targets.includes(target)));
    if (targets.length) kept.push({ ...effect, targets });
  }
  return [...kept, ...incoming].sort((a,b) => a.instance < b.instance ? -1 : a.instance > b.instance ? 1 : 0);
}

export function elapse(state: Timeline, ticks: number, release: readonly string[] = []) {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw Error("Invalid elapsed time");
  const expired: string[] = [];
  function age(effects: readonly Effect[], elapsed: number) {
    return effects.flatMap(effect => {
      if ((effect.concentration && release.includes(effect.concentration)) ||
          (effect.remaining !== undefined && effect.remaining <= elapsed)) {
        expired.push(effect.instance);
        return [];
      }
      return [effect.remaining === undefined ? effect : { ...effect, remaining: effect.remaining - elapsed }];
    });
  }
  const { pending } = state;
  const costs: Cost[] = [];
  const step = Math.min(ticks, pending?.remaining ?? ticks);
  if (pending && (!Number.isSafeInteger(pending.remaining) || pending.remaining < 1)) throw Error("Invalid casting duration");
  let effects = age(state.effects, step);
  if (pending && step === pending.remaining) {
    costs.push(...pending.costs);
    effects = age(applyEffects(effects, pending.effects), ticks - step);
  }
  effects.sort((a,b) => a.instance < b.instance ? -1 : a.instance > b.instance ? 1 : 0);
  return { effects, expired: expired.sort(), costs,
    ...(pending && step < pending.remaining && { pending: { ...pending, remaining: pending.remaining - step } }) };
}

export function interrupt(state: Timeline, policy: "spend" | "release") {
  return { effects: state.effects, costs: policy === "spend" ? state.pending?.costs ?? [] : [] };
}

export type Turn = { standard?: boolean; move?: boolean; swift?: boolean; fullRound?: boolean };
export function guidance(state: Timeline, target: string, used: Turn = {}) {
  const limits = state.effects.filter(e => e.targets.includes(target) && e.restriction === "staggered")
    .map(e => e.instance).sort();
  const busy = state.pending ? ["Completing " + state.pending.instance] : [];
  const actions = ["standard","move","fullAttack","fullRound","swift"] as const;
  return actions.map(action => {
    const reasons = [...busy];
    const full = action === "fullAttack" || action === "fullRound";
    if (action !== "swift" && limits.length && (full || used.move || used.standard))
      reasons.push("Only a standard or move action from " + limits.join(", "));
    if (action === "swift" ? used.swift : used.fullRound || (full ? used.standard || used.move :
      action === "standard" ? used.standard : used.standard && used.move)) reasons.push("Already spent");
    return { action, reasons, available: !reasons.length };
  });
}
