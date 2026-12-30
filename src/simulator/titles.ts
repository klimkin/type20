// Trace check reads to the display fields that can use them. Scripts on
// one pick share fields, but only explicitly shared procedure parameters
// connect their locals. The interpreter reports only reads actually made.
export function scriptLines(source: string) {
  return source.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("~"));
}

type Destination = { target: string; loop?: string };
export type TitlePlan = Map<string, Map<number, Set<Destination>>>;
type Read = Set<Destination>;
type Inputs = Set<Read>;
type Variables = Map<string, Inputs>;

export function titlePlan(events: readonly { body: string }[], procedures: ReadonlyMap<string,string>) {
  const plan: TitlePlan = new Map();
  const check = /\[(skTotal|svTotal)\]/;
  if (!events.some(e => check.test(e.body)) && ![...procedures.values()].some(body => check.test(body))) return plan;
  const fields: Variables = new Map();
  const privateLocals = new Map<string, Variables>();
  const stack = new Set<string>();
  function walk(source: string, locals: Variables, outer: Inputs) {
    const lines = scriptLines(source);
    const reads = plan.get(source) ?? new Map<number, Read>();
    plan.set(source, reads);
    const guards: Inputs[] = [outer];
    const collections: string[] = [];
    const exits: Inputs = new Set();
    for (const [i, raw] of lines.entries()) {
      const line = raw.replace(/"[^"]*"/g, "");
      if (/^(endif|loop|next|nexteach)$/.test(line)) {
        guards.pop();
        if (line === "nexteach") collections.pop();
        continue;
      }
      if (line.startsWith("foreach ")) collections.push(raw);
      const inputs: Inputs = new Set([...guards.at(-1)!, ...exits]);
      if (check.test(line)) {
        const destinations = reads.get(i) ?? new Set<Destination>();
        reads.set(i, destinations);
        inputs.add(destinations);
      }
      const set = /^(\S+) ([+\-&]?=) (.*)$/.exec(line);
      const rhs = set ? set[3]! : line;
      for (const token of rhs.match(/(?:\w+(?:\[\w+\])?\.)*field\[\w+\]\.(?:text|value)|\b\w+\b/g) ?? [])
        for (const read of locals.get(token) ?? fields.get(token) ?? []) inputs.add(read);
      if (/^(if\b|while |for |foreach )/.test(line)) guards.push(inputs);
      if (line.startsWith("elseif")) guards[guards.length - 1] = inputs;
      // An early exit controls only the remaining steps of this invocation.
      if (/^done(if\b|$)/.test(line)) for (const read of inputs) exits.add(read);
      const name = /^var (\w+) as /.exec(line)?.[1];
      if (name && !locals.has(name)) locals.set(name, new Set());
      const call = /^call (\w+)$/.exec(line)?.[1];
      if (call && !stack.has(call)) {
        const body = procedures.get(call);
        if (body) {
          const callee = privateLocals.get(call) ?? new Map<string, Inputs>();
          privateLocals.set(call, callee);
          const shared = [...body.matchAll(/^\s*var (\w+) as /gm)].map(m => m[1]!).filter(id => locals.has(id));
          for (const id of shared) callee.set(id, new Set(locals.get(id)));
          stack.add(call);
          walk(body, callee, inputs);
          stack.delete(call);
          for (const id of shared) locals.set(id, callee.get(id)!);
        }
      }
      if (!set) continue;
      const target = set[1]!;
      const store = target.includes("[") ? fields : locals;
      if (set[2] !== "=" || guards.length > 1 || exits.size)
        for (const read of store.get(target) ?? []) inputs.add(read);
      store.set(target, inputs);
      if (target.endsWith("field[livename].text")) {
        const loop = target.startsWith("eachpick.") && collections.at(-1);
        const destination = { target, ...(loop && { loop }) };
        for (const read of inputs) read.add(destination);
      }
    }
  }
  for (const event of events) {
    privateLocals.clear();
    walk(event.body, new Map(), new Set());
  }
  return plan;
}
