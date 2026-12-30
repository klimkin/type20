// Durations only. The caller supplies elapsed six-second ticks, stable
// application IDs and target IDs. Inspection never advances the session.
export type Effect = {
  dismissible?:boolean;
  source?: string;
  casterLevel?: number;
  instance: string;
  id: string;
  targets: readonly string[];
  remaining?: number;
  suppressed?: readonly { target: string; by: readonly string[] }[];
  concentration?: string;
  rule?: string;
  restriction?: "staggered";
};
export type Cost = { kind: "slot" | "bond" | "wand" | "scroll" | "channel" | "domain"; source: string; id: string }
  | { kind:"material"; source:string; id:string; amount:number };
export type Pending = {
  actor?: string;
  instance: string;
  remaining: number;
  costs: readonly Cost[];
  effects: readonly Effect[];
};
export type Timeline = { effects: readonly Effect[]; pending?: Pending };

export function dismiss(state:Timeline, instance:string, source:string) {
  const effect = state.effects.find(e => e.instance === instance);
  if (!effect?.dismissible || !source || source !== effect.source)
    return {reasons:["Only the caster can dismiss a dismissible spell"]};
  const effects = state.effects.filter(e => e !== effect);
  return {reasons:[],action:"standard",proposed:{...state,effects:elapse({effects},0).effects}};
}

export function applyEffects(existing: readonly Effect[], incoming: readonly Effect[]) {
  const kept = existing.map(effect => {
    const targets: string[] = [];
    const suppressed: { target: string; by: string[] }[] = [];
    const hidden = effect.suppressed ?? [];
    for (const target of [...effect.targets, ...hidden.map(row => row.target)]) {
      const by = [...hidden.find(row => row.target === target)?.by ?? []];
      for (const next of incoming) if (next.id === effect.id && next.targets.includes(target)) by.push(next.instance);
      if (by.length) suppressed.push({ target, by });
      else targets.push(target);
    }
    return { ...effect, targets, ...(suppressed.length && { suppressed }) };
  });
  const all = [...kept,...incoming];
  if (new Set(all.map(e => e.instance)).size !== all.length) throw Error("Duplicate effect instance");
  return all.sort((a,b) => a.instance < b.instance ? -1 : a.instance > b.instance ? 1 : 0);
}

export function elapse(state: Timeline, ticks: number, release: readonly string[] = []) {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw Error("Invalid elapsed time");
  const expired: string[] = [];
  function age(effects: readonly Effect[], elapsed: number) {
    const live = effects.flatMap(effect => {
      if ((effect.concentration && release.includes(effect.concentration)) ||
          (effect.remaining !== undefined && effect.remaining <= elapsed)) {
        expired.push(effect.instance);
        return [];
      }
      return [effect.remaining === undefined ? effect : { ...effect, remaining: effect.remaining - elapsed }];
    });
    const ids = new Set(live.map(e => e.instance));
    return live.map(effect => {
      if (!effect.suppressed) return effect;
      const { suppressed, ...visible } = effect;
      const targets = [...effect.targets];
      const hidden = suppressed.flatMap(row => {
        const by = row.by.filter(id => ids.has(id));
        if (by.length) return [{ ...row, by }];
        targets.push(row.target);
        return [];
      });
      return { ...visible, targets: targets.sort(), ...(hidden.length && { suppressed: hidden }) };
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
export function occupied(state: Timeline, actor: string) {
  const { pending } = state;
  return pending && (!pending.actor || pending.actor === actor) ? ["Completing " + pending.instance] : [];
}
export function guidance(state: Timeline, target: string, used: Turn = {}, restricted = false) {
  const limits = state.effects.filter(e => e.targets.includes(target) && e.restriction === "staggered")
    .map(e => e.instance).sort();
  const busy = occupied(state,target);
  if (restricted) limits.push("health");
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
