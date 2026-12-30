// Trace check reads to the display fields that can use them. Scripts on
// one pick share fields, but only explicitly shared procedure parameters
// connect their locals. The interpreter reports only reads actually made.
export function scriptLines(source: string) {
  return source.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("~"));
}

type Loop = { source: string };
type Destination = { target: string; loop?: Loop };
type Line = { reads: Set<Destination>; writes: Set<Destination>; guards: Set<Destination>; loop?: Loop };
export type TitlePlan = Map<string, Map<number, Line>>;
type Input = { from: Input[]; control?: Input[]; check?: Line; guard?: Line };
type Variables = Map<string, Input>;

export function titlePlan(events: readonly { body: string }[], procedures: ReadonlyMap<string,string>) {
  const plan: TitlePlan = new Map();
  const check = /\[(skTotal|svTotal)\]/;
  if (!events.some(e => check.test(e.body)) && ![...procedures.values()].some(body => check.test(body))) return plan;
  const fields: Variables = new Map();
  const privateLocals = new Map<string, Variables>();
  const stack = new Set<string>();
  const titles = new Map<Destination, Input>();
  const collectionsBySource = new Map<string, Map<number, Loop>>();

  // Give a loop its own input nodes. The last value on one pass feeds the
  // next pass, without changing what an earlier script read before the loop.
  const iterations: Map<Variables, Variables>[] = [];
  function slot(store: Variables, name: string) {
    let value: Input = store.get(name) ?? { from: [] };
    // Bind lazily so a field or procedure local first encountered inside
    // the loop also has a path back from the following iteration.
    for (const iteration of iterations) {
      let start = iteration.get(store);
      if (!start) iteration.set(store, start = new Map());
      if (!start.has(name)) {
        value = { from: [value] };
        start.set(name, value);
      }
    }
    store.set(name, value);
    return value;
  }

  function walk(source: string, locals: Variables, outer: Input, conditional = false, collection?: Loop) {
    const lines = scriptLines(source);
    const trace = plan.get(source) ?? new Map<number, Line>();
    plan.set(source, trace);
    const sites = collectionsBySource.get(source) ?? new Map<number, Loop>();
    collectionsBySource.set(source,sites);
    const guards = [outer];
    const loops: Input[] = [];
    const collections = [collection];
    const exits: Input[] = [];
    for (const [i, raw] of lines.entries()) {
      const line = raw.replace(/"[^"]*"/g, "");
      if (/^(endif|loop|next|nexteach)$/.test(line)) {
        guards.pop();
        if (line !== "endif" && loops.pop()) {
          for (const [store, start] of iterations.pop()!)
            for (const [name, join] of start) join.from.push(store.get(name)!);
        }
        if (line === "nexteach") collections.pop();
        continue;
      }
      const control = [guards.at(-1)!, ...exits];
      const input: Input = { from: [...control], control };
      const guarded = conditional || guards.length > 1 || exits.length > 0;
      if (/^(while |for |foreach )/.test(line)) {
        iterations.push(new Map());
        loops.push(input);
      }
      const current = collections.at(-1);
      if (line.startsWith("foreach ")) {
        // A procedure can run more than once. Its compiled statements
        // and lexical loop identities are shared by all invocations.
        if (!sites.has(i)) sites.set(i, { source: raw });
        collections.push(sites.get(i)!);
      }
      function record() {
        let info = trace.get(i);
        if (!info) trace.set(i, info = { reads: new Set(), writes: new Set(), guards: new Set(),
          ...(current && { loop: current }) });
        return info;
      }
      if (check.test(line)) input.check = record();
      if (/^(?:if\b|elseif\b|while |foreach |doneif\b)/.test(line)) input.guard = record();
      const set = /^(\S+) ([+\-&]?=) (.*)$/.exec(line);
      const rhs = set ? set[3]! : line;
      for (const token of rhs.match(/(?:\w+(?:\[\w+\])?\.)*field\[\w+\]\.(?:text|value)|\b\w+\b/g) ?? []) {
        const store = token.includes("[") ? fields : locals;
        if (store === fields || store.has(token)) input.from.push(slot(store,token));
      }
      if (/^(if\b|while |for |foreach )/.test(line)) guards.push(input);
      if (line.startsWith("elseif")) guards[guards.length - 1] = input;
      if (/^done(if\b|$)/.test(line)) {
        exits.push(input);
        for (const loop of loops) {
          loop.from.push(input);
          loop.control!.push(input);
        }
      }
      const name = /^var (\w+) as /.exec(line)?.[1];
      if (name && !locals.has(name)) locals.set(name, { from: [] });
      const call = /^call (\w+)$/.exec(line)?.[1];
      if (call && !stack.has(call)) {
        const body = procedures.get(call);
        if (body) {
          const callee = privateLocals.get(call) ?? new Map<string, Input>();
          privateLocals.set(call, callee);
          const shared = [...body.matchAll(/^\s*var (\w+) as /gm)].map(m => m[1]!).filter(id => locals.has(id));
          for (const id of shared) callee.set(id, slot(locals,id));
          stack.add(call);
          walk(body, callee, input, guarded, collections.at(-1));
          stack.delete(call);
          for (const id of shared) locals.set(id, callee.get(id)!);
        }
      }
      if (!set) continue;
      const target = set[1]!;
      const store = target.includes("[") ? fields : locals;
      const previous = slot(store,target);
      const title = target.endsWith("field[livename].text");
      // A later read can see the combined value. Only the new contribution
      // belongs to this write, since eachpick can name different recipients.
      store.set(target, set[2] !== "=" || guarded ? { from: [input, previous] } : input);
      if (title) {
        const loop = /^(eachpick|focus)\./.test(target) && collections.at(-1);
        const destination = { target, ...(loop && { loop }) };
        record().writes.add(destination);
        titles.set(destination, input);
      }
    }
  }
  for (const event of events) {
    privateLocals.clear();
    walk(event.body, new Map(), { from: [] });
  }
  // A skipped title has no write to observe. Find the guards influenced
  // by checks, so the interpreter can resolve recipients in that context.
  const users = new Map<Input, Input[]>();
  const affected = new Set<Input>();
  const queue = [...titles.values()];
  while (queue.length) {
    const input = queue.pop()!;
    if (users.has(input)) continue;
    users.set(input, []);
    if (input.check) affected.add(input);
    queue.push(...input.from);
  }
  for (const input of users.keys()) for (const dependency of input.from) users.get(dependency)!.push(input);
  for (const input of affected) for (const user of users.get(input)!) affected.add(user);
  for (const [target, input] of titles) {
    const pending = [input], visited = new Set<Input>();
    while (pending.length) {
      const value = pending.pop()!;
      if (visited.has(value)) continue;
      visited.add(value);
      value.check?.reads.add(target);
      pending.push(...value.from);
    }
    // Only control flow can skip this assignment. A check used to compute
    // its value need not reach every pick in the surrounding collection.
    visited.clear();
    pending.push(input);
    while (pending.length) {
      const value = pending.pop()!;
      if (visited.has(value)) continue;
      visited.add(value);
      if (affected.has(value)) value.guard?.guards.add(target);
      if (value.control) pending.push(...value.control);
    }
  }
  return plan;
}
