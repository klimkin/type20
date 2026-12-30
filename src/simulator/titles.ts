// Trace check reads to the display fields that can use them. Scripts on
// one pick share fields, but only explicitly shared procedure parameters
// connect their locals. The interpreter reports only reads actually made.
export function scriptLines(source: string) {
  return source.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("~"));
}

type Loop = { source: string };
type Focus = { loop: Loop; at: number };
type Destination = { target: string; replace: boolean; loop?: Loop; focus?: Focus; candidates: Set<Loop> };
type Line = { at: number; reads: Set<Destination>; writes: Set<Destination>; guards: Set<Destination>; loop?: Loop; call?: TitlePlan };
export type TitlePlan = Map<number, Line>;
type Input = { from: Input[]; control?: Input[]; check?: Line; guard?: Line; selected?: Loop; recipient?: Input };
type Variables = Map<string, Input>;

export function titlePlan<T extends { body: string }>(events: readonly T[], procedures: ReadonlyMap<string,string>) {
  const plan = Object.assign(new Map<T, TitlePlan>(), { usesFocus: false });
  const check = /\[(skTotal|svTotal|livename)\]|\.chosen\.livename\b/;
  if (!events.some(e => check.test(e.body)) && ![...procedures.values()].some(body => check.test(body))) return plan;
  const fields: Variables = new Map();
  const privateLocals = new Map<string, Variables>();
  const stack = new Set<string>();
  const titles = new Map<Destination, Input>();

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

  // Inside a branch or iteration an assignment replaces the old value.
  // Keep the skipped path only at the join, including procedure outputs.
  const scopes: Map<Variables, Variables>[] = [];
  function assign(store: Variables, name: string, value: Input) {
    const previous = slot(store,name);
    for (const scope of scopes) {
      let saved = scope.get(store);
      if (!saved) scope.set(store, saved = new Map());
      if (!saved.has(name)) saved.set(name, previous);
    }
    store.set(name,value);
  }
  function join() {
    for (const [store, saved] of scopes.pop()!)
      for (const [name, prior] of saved) store.set(name,{ from: [prior, store.get(name)!] });
  }

  let sequence = 0;
  function walk(source: string, locals: Variables, outer: Input, collection?: Loop, focus?: Focus, initial?: Input): TitlePlan {
    const lines = scriptLines(source);
    // Call sites may pass different arguments and operate on different
    // recipients, even when their procedure text is identical.
    const trace: TitlePlan = new Map();
    // The interpreter passes focus into a procedure by value. Treat it
    // like a local across branches and iterations within this frame.
    const selection: Variables = new Map();
    if (initial) selection.set("focus",initial);
    const guards = [outer];
    const loops: Input[] = [];
    const collections = [collection];
    const enclosing: (Focus | undefined)[] = [];
    const exits: Input[] = [];
    const depth = scopes.length;
    for (const [i, raw] of lines.entries()) {
      const at = sequence++;
      const line = raw.replace(/"[^"]*"/g, "");
      if (line.includes("focus.field[livename]")) plan.usesFocus = true;
      if (/^(endif|loop|next|nexteach)$/.test(line)) {
        guards.pop();
        focus = enclosing.pop();
        join();
        if (line !== "endif" && loops.pop()) {
          for (const [store, start] of iterations.pop()!)
            for (const [name, join] of start) join.from.push(store.get(name)!);
        }
        if (line === "nexteach") collections.pop();
        continue;
      }
      // An elseif tests the path that skipped the previous assignment.
      // Restore that path before resolving the condition's operands.
      if (/^else(if)?\b/.test(line)) {
        focus = enclosing.at(-1);
        join();
        scopes.push(new Map());
      }
      const control = [guards.at(-1)!, ...exits];
      const input: Input = { from: [...control], control };
      if (/^(while |for |foreach )/.test(line)) {
        iterations.push(new Map());
        loops.push(input);
      }
      const current = collections.at(-1);
      if (line.startsWith("foreach ")) collections.push({ source: raw });
      if (line.endsWith(".setfocus") || line === "call foctoclass") {
        focus = line === "perform eachpick.setfocus" && current ? { loop: current, at } : undefined;
        if (focus) input.selected = focus.loop;
        assign(selection,"focus",input);
      }
      if (line.includes("focus.") || line.includes("state.isfocus")) {
        const selected = slot(selection,"focus");
        input.from.push(selected);
        if (line.startsWith("focus.field[livename].text ")) input.recipient = selected;
      }
      function record() {
        let info = trace.get(i);
        if (!info) trace.set(i, info = { at, reads: new Set(), writes: new Set(), guards: new Set(),
          ...(current && { loop: current }) });
        return info;
      }
      if (/^(?:if\b|elseif\b|while |foreach |doneif\b)/.test(line)) input.guard = record();
      const set = /^(\S+) ([+\-&]?=) (.*)$/.exec(line);
      const rhs = set ? set[3]! : line;
      if (check.test(rhs)) input.check = record();
      for (const token of rhs.match(/(?:\w+(?:\[\w+\])?\.)*field\[\w+\]\.(?:text|value)|\b\w+\b/g) ?? []) {
        const store = token.includes("[") ? fields : locals;
        if (store === fields || store.has(token)) input.from.push(slot(store,token));
      }
      if (/^(if\b|while |for |foreach )/.test(line)) {
        guards.push(input);
        enclosing.push(focus);
        scopes.push(new Map());
      }
      if (/^elseif\b/.test(line)) guards[guards.length - 1] = input;
      if (/^done(if\b|$)/.test(line)) {
        // An early return preserves the current outputs for the caller.
        // It cannot affect reads on a path that continued past it.
        scopes.splice(depth, 0, new Map());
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
          record().call = walk(body, callee, input, collections.at(-1), focus, slot(selection,"focus"));
          stack.delete(call);
          for (const id of shared) assign(locals, id, callee.get(id)!);
        }
      }
      if (!set) continue;
      const target = set[1]!;
      if (target.endsWith("field[livename].text")) {
        // Resolve copies by the identity of the pick at runtime. Eachpick,
        // focus and a menu can all refer to the same display field.
        const destination = { target, replace: set[2] === "=", candidates: new Set<Loop>(),
          ...(target.startsWith("eachpick.") && current && { loop: current }),
          ...(target.startsWith("focus.") && focus && { focus }) };
        record().writes.add(destination);
        titles.set(destination, input);
      } else {
        const store = target.includes("[") ? fields : locals;
        const previous = slot(store,target);
        assign(store, target, set[2] !== "=" ? { from: [input, previous] } : input);
      }
    }
    while (scopes.length > depth) join();
    return trace;
  }
  for (const event of events) {
    privateLocals.clear();
    plan.set(event, walk(event.body, new Map(), { from: [] }));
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
    // Without a replacement check we cannot run the other path. Retain
    // the possible recipients of a conditional selection for that case.
    if (input.recipient && affected.has(input.recipient)) {
      const choices = [input.recipient];
      while (choices.length) {
        const choice = choices.pop()!;
        if (visited.has(choice)) continue;
        visited.add(choice);
        if (choice.selected) target.candidates.add(choice.selected);
        else if (!choice.control) choices.push(...choice.from);
      }
      visited.clear();
    }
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
