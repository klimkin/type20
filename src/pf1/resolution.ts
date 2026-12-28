import type { Action } from "../adjustment/nodes";
import type { Step } from "../adjustment";
import { Analysis, concurrent, describeAccess, describeEffect, inSequence, limit, note, ordered, type Effect } from "./analysis";
import { finalValue, inputsOf, latest, overlaps, pickAccess, schedule } from "./dependencies";
import { scriptStep, timing } from "./timing";

export type Slot = (typeof timing)[Step];

type DescriptionStep = "checks" | "actorSummary" | "presentation";

export class OrderingError extends Error {}

export function base(action: Action, description: DescriptionStep): Step {
  if ("stat" in action) return action.stat.step;
  if ("step" in action) return action.step;
  switch (action.kind) {
    case "appendDescription": return description;
    case "damageNote": case "situational": return action.kind;
    case "title": case "annotate": return "presentation";
    case "proficiency": return "equipment";
    default: throw Error("Expected a single effect");
  }
}

function dependency(reader: Effect, writer: Effect, explicit: boolean) {
  // A standalone limit waits for sequenced reads, including guards on
  // notes that do not write a field. The text itself reads the final value.
  const bound = !explicit && limit(reader.action) && !inSequence(reader) ? reader.target : undefined;
  if (bound && inSequence(writer)) {
    const reads = note(writer.action) ? writer.guard : writer.inputs;
    if (reads.fields.some(input => overlaps(input, bound)))
      reader.before.set(writer, "limit after " + describeEffect(writer));
  }
  const field = writer.target;
  if (!field) return;
  const reads = reader.inputs.fields.some(input => overlaps(field, input));
  // A note's value is always final. Conditions are checked at their own
  // point in a sequence and cannot be moved across a write to the guard.
  if (note(reader.action) && reader.inputs.fields.slice(reader.guard.fields.length).some(input => overlaps(field, input))) {
    reader.before.set(writer, "final " + describeAccess(field));
  }
  if (explicit) return;
  if (reads && finalValue(field)) reader.before.set(writer, "final " + describeAccess(field));
  if (bound && overlaps(bound, field) && (!limit(writer.action) || inSequence(writer) ||
      (reader.action.kind === "capAt" && writer.action.kind === "floorAt")))
    reader.before.set(writer, "limit after " + describeEffect(writer));
}

// A guard around the entire sequence has already been tested. Only a
// guard local to the note must stay on its own side of a sequence step.
function guardsNote(reader: Effect, writer: Effect) {
  const field = writer.target;
  return field && note(reader.action) && reader.parents.some(block =>
    !writer.parents.includes(block) && inputsOf(block).fields.some(input => overlaps(field, input)));
}

function precedences(a: Effect, b: Effect) {
  if (!concurrent(a,b)) return;
  const explicit = ordered(a,b);
  if (explicit && !note(a.action) && !note(b.action)) b.before.set(a, "preceding sequence step");
  if (explicit && (guardsNote(a,b) || guardsNote(b,a))) b.before.set(a, "sequence condition");
  if (a.action.kind === "appendDescription" && b.action.kind === "appendDescription") {
    const left = a.action.target, right = b.action.target;
    const shared = left && right ? overlaps(pickAccess(left, "DescAppend"), pickAccess(right, "DescAppend"))
      : !left && !right && a.owner.entry === b.owner.entry;
    if (shared) b.before.set(a, "description order");
  }
  if (a.action.kind === "annotate" && b.action.kind === "annotate" &&
      overlaps(pickAccess(a.action.target, "livename"), pickAccess(b.action.target, "livename")))
    b.before.set(a, "annotation order");
  dependency(a,b,explicit);
  dependency(b,a,explicit);
}

function stepDescription(effect: Effect) {
  const path = [...effect.parents, effect.action];
  return effect.parents.flatMap((block,i) => block.kind === "ordered"
    ? ["sequence step " + (block.effects.indexOf(path[i+1]!) + 1)] : []).join(", ");
}

// An unstable block is one scheduling unit. Visit its external
// dependencies first, then its children without interleaving siblings.
function changingGuards(analysis: Analysis, effects: Effect[]) {
  const blocks = new Map<Action, Set<Effect>>();
  for (const effect of effects) for (const block of effect.parents) {
    if (block.kind !== "when" && block.kind !== "each") continue;
    const members = blocks.get(block) ?? new Set<Effect>();
    members.add(effect);
    blocks.set(block, members);
  }
  for (const [block, members] of blocks)
    if (members.size < 2 || analysis.stable(block)) blocks.delete(block);
  return blocks;
}

// Adjacent effects in one script share a priority. Across separately
// emitted entries a dependency needs a strictly later priority.
export function resolve(analysis: Analysis, description: DescriptionStep = "checks") {
  analysis.validate();
  const effects = [...analysis.effects.values()];
  for (let i = 0; i < effects.length; i++)
    for (let j = 0; j < i; j++) precedences(effects[j]!, effects[i]!);
  const guards = changingGuards(analysis, effects);

  const visiting = new Map<Action, Effect>();
  const describe = (effect: Effect) => [stepDescription(effect), describeEffect(effect, analysis.name)]
    .filter(Boolean).join(" — ");
  function conflict(reason: string, involved: Iterable<Effect>, advice: string) {
    const details = [...new Set(involved)].map(describe).join(" / ");
    return new OrderingError(analysis.label + " — " + details + " — " + reason + ". " + advice);
  }
  function split(block: Action, outside: Iterable<Effect>) {
    return conflict("cannot split a changing condition or filter to run an intervening effect",
      [...guards.get(block)!, ...outside], "Move the dependent effect outside the condition or use a stable test.");
  }
  function cycle(start: Action) {
    const path = [...visiting.keys()].slice([...visiting.keys()].indexOf(start));
    return path.flatMap(action => [...(guards.get(action) ?? [visiting.get(action)!])]);
  }
  const position = new Map<Action, number>();
  const slots = new Map<string, Slot>();
  function visit(effect: Effect, depth = 0) {
    if (position.has(effect.action)) return;
    for (let i = depth; i < effect.parents.length; i++) {
      const block = effect.parents[i]!;
      const members = guards.get(block);
      if (!members) continue;
      if (visiting.has(block)) throw split(block, cycle(block));
      visiting.set(block, effect);
      for (const member of members) for (const prior of member.before.keys())
        if (!members.has(prior)) visit(prior, depth);
      for (const member of members) visit(member, i + 1);
      visiting.delete(block);
      return;
    }
    const context = analysis.label + " — " + describe(effect);
    if (visiting.has(effect.action))
      throw conflict("circular dependency between required calculation steps", cycle(effect.action),
        "Remove a dependency or move the final display after the changes it reads.");
    visiting.set(effect.action, effect);
    let ready = effect.inputs.ready;
    for (const [prior, reason] of effect.before) {
      visit(prior, depth);
      ready = latest(ready, { step: prior.scheduled!, source: reason });
    }
    const step = schedule(base(effect.action, description), ready, context);
    effect.scheduled = step;
    effect.reason = ready?.source ?? "target timing";
    const nominal = timing[scriptStep(step)];
    const [phase, priority] = nominal;
    let actual = priority;
    for (const prior of effect.before.keys()) {
      const [p, n] = prior.slot!;
      if (p !== phase) continue;
      const separate = prior.owner.entry !== effect.owner.entry || (effect.owner.profile && !prior.owner.profile);
      actual = Math.max(actual, n + (separate ? 1 : 0));
    }
    const key = phase + "/" + actual;
    if (!slots.has(key)) slots.set(key, actual === priority ? nominal : [phase,actual]);
    effect.slot = slots.get(key)!;
    visiting.delete(effect.action);
    position.set(effect.action, position.size);
  }
  for (const effect of effects) visit(effect);
  for (const [block, members] of guards) {
    const slots = new Set([...members].map(member => member.slot!));
    if (slots.size > 1 && containsSequence(block))
      throw conflict("a changing " + (block.kind === "each" ? "filter" : "condition") +
        " cannot be tested once across different stages of character calculation", members,
        "Use a stable test or separate the steps. [" + [...slots].map(slot => slot.join(" ")).join(" → ") + "]");
  }

  // Retain block structure (including pick bindings) when moving a final
  // read or limit past a sibling. Only stable guards can be split.
  return (roots: readonly Action[]) => {
    const selected = new Set(roots);
    const leaves = effects.filter(e => selected.has(e.parents[0] ?? e.action));
    leaves.sort((a,b) => position.get(a.action)! - position.get(b.action)!);
    function rebuild(items: Effect[], depth: number): Action[] {
      const result: Action[] = [];
      const seen = new Set<Action>();
      for (let i = 0; i < items.length;) {
        const item = items[i]!;
        const block = item.parents[depth];
        if (!block || !("effects" in block)) {
          result.push(item.action);
          i++;
          continue;
        }
        if (seen.has(block) && guards.has(block))
          throw split(block, [items[i - 1]!]);
        seen.add(block);
        let end = i + 1;
        while (end < items.length && items[end]!.parents[depth] === block) end++;
        const actions = rebuild(items.slice(i,end), depth + 1);
        result.push({ ...block, effects: actions });
        i = end;
      }
      return result;
    }
    return rebuild(leaves, 0);
  };
}

function containsSequence(action: Action): boolean {
  return action.kind === "ordered" || ("effects" in action && action.effects.some(containsSequence));
}
