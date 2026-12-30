import { type NonEmpty, describeInput, integerInRange, literal, thingId } from "./identity";

const identifier = /^[A-Za-z][A-Za-z0-9_]{0,19}$/;

export function key(id: string) {
  if (typeof id !== "string" || !identifier.test(id)) throw Error("Invalid record ID: " + id);
  return id;
}

export type ScriptKind = "eval" | "evalrule" | "validate" | "label" | "trigger" | "exprreq" | "procedure" | "position";

export class UninitializedProcedureLocal extends Error {}

const reserved = new Set(["activated", "count"]);

// Hero Lab exchanges every matching declaration across a call, even
// compiler temporaries. Only explicit parameters should cross that boundary.
const privatePrefix = "t20p";
const nestedPrefix = "t20q";

// Procedure IDs can differ only at the very end. Keep a short, stable
// identifier even for calls into other files, and check it at every edge.
export function nestedNamespace(id: string) {
  return nestedPrefix + Bun.SHA256.hash(id.toLowerCase(), "hex").slice(0,4);
}

type Loop = {
  kind: "eachpick" | "eachthing" | "range" | "while";
  exits: Set<string>[];
  flag?: string;
};

export function guardLoop(flag: string, body: string) {
  return "if ("+flag+" = 0) then\n  "+body.replaceAll("\n","\n  ")+"\nendif";
}

// Preserve the bindings on each script. Both private locals and
// shared arguments appear as "var" in the emitted text.
export const scriptBindings = new WeakMap<object, Scope["parameters"]>();
export type ParameterBinding = {
  name: string; kind: string; owners: Map<string,string>; assignments: number; referenced: boolean;
};

export class Scope {
  remember<const T extends readonly unknown[]>(script: T): T {
    scriptBindings.set(script,this.parameters);
    return script;
  }
  constructor(readonly script: ScriptKind = "eval", readonly procedure?: string,
    private readonly namespace = procedure ? privatePrefix : "") {}
  selectionReads?: Set<string>;
  temporaryCount = 0;
  isolateTemporaries = false;
  private initialized = new Set<string>();
  private editsAllowed = false;
  private terminated = false;
  private loops: Loop[] = [];
  get loopExits() { return this.loops.at(-1)?.exits.length; }
  get loopFlag() { return this.loops.at(-1)?.flag; }
  loop(kind: Loop["kind"], render: () => string, needsFlag = false) {
    const loop: Loop = { kind, exits: [] };
    const paths = this.alternatives(loop.exits);
    this.loops.push(loop);
    try {
      const code = paths.path(render);
      // Only fixed, inclusive ranges guarantee at least one iteration.
      if (kind === "range") paths.merge();
      if (needsFlag) loop.flag ??= this.scratch("exited","number");
      const flag = loop.flag;
      if (flag) this.pending!.push("var "+flag+" as number",flag+" = 0");
      return { code, flag };
    } finally {
      this.loops.pop();
    }
  }
  current(kind: "eachpick" | "eachthing") {
    if (!this.loops.some(loop => loop.kind === kind))
      throw Error(kind + " requires a matching " + (kind === "eachpick" ? "pick" : "definition") + " loop");
    return kind;
  }
  exitLoop() {
    const loop = this.loops.at(-1);
    if (!loop) throw Error("exitLoop requires an enclosing loop");
    if (!this.terminated) loop.exits.push(new Set(this.initialized));
    this.terminate();
    loop.flag ??= this.scratch("exited","number");
    return loop.flag+" = 1";
  }
  terminate() { this.terminated = true; }
  allowEdits() { this.editsAllowed = true; }
  savedWrite(id: string) {
    // Classic grants the button trigger itself permission, never its callees.
    if (this.script !== "trigger" && !this.editsAllowed) {
      const owner = this.procedure ? "Procedure " + this.procedure : "The " + this.script + " script";
      throw Error(`${owner} needs allowEdits before writing saved field ${id}`);
    }
  }
  assigned(name: string, readsPrevious = false) {
    if (!this.procedure || !this.names.has(name.toLowerCase()) || this.parameters.has(name.toLowerCase())) return;
    if (readsPrevious) this.requireInitialized(name);
    this.initialized.add(name);
  }
  private requireInitialized(name: string) {
    if (this.procedure && !this.terminated && !this.initialized.has(name)) {
      const hint = [...this.variables].find(([,allocated]) => allocated === name)?.[0].hint ?? name;
      throw new UninitializedProcedureLocal(`Procedure ${this.procedure} must set ${hint} before reading it on every call`);
    }
  }
  // A branch or a loop can be skipped. Only writes made on every path
  // can initialize a scratch variable for the following statement.
  alternatives(paths: Set<string>[] = []) {
    const before = this.initialized, edits = this.editsAllowed, terminated = this.terminated;
    return {
      path: (render: () => string) => {
        this.initialized = new Set(before);
        try {
          const code = render();
          if (!this.terminated) paths.push(this.initialized);
          return code;
        } finally {
          this.initialized = before;
          this.editsAllowed = edits;
          this.terminated = terminated;
        }
      },
      merge: () => {
        if (this.procedure && !paths.length) this.terminated = true;
        for (const name of paths[0] ?? [])
          if (paths.every(path => path.has(name))) before.add(name);
      },
    };
  }
  private customFields = new Map<string,string>();
  private variables = new Map<Local<number | string>, string>();
  private referenced = new Set<Local<number | string>>();
  // Classic reserves these words even in local declarations (docs/simulator.md).
  private names = new Set(reserved);
  // Reserve names case-insensitively, but Classic only shares exact spellings.
  private readonly declarations: { name: string; first: string; owner: string; kind: string }[] = [];
  readonly parameters = new Map<string,ParameterBinding>();
  private pending?: string[] | undefined;
  bindField(path: string, storage: string) {
    const id = path.toLowerCase();
    const previous = this.customFields.get(id);
    if (previous && previous !== storage)
      throw Error(`Conflicting storage for ${path} in ${this.script}: ${previous} and ${storage}`);
    this.customFields.set(id,storage);
  }
  statement(build: () => string) {
    const { setup, code } = this.prepare(build);
    return [...setup, code].join("\n");
  }
  prepare(build: () => string) {
    const parent = this.pending;
    this.pending = [];
    try {
      return { setup: this.pending, code: build() };
    } finally {
      this.pending = parent;
    }
  }
  private scratch(hint: string,kind: "number" | "string") {
    if (this.isolateTemporaries) hint = "t20v" + (++this.temporaryCount);
    return this.allocate(kind === "number" ? local(hint) : local(hint,"string"));
  }
  temporary(hint: string,kind: "number" | "string",body: (name: string) => string) {
    if (!this.pending) throw Error("A calculated expression needs a script context");
    const name = this.scratch(hint,kind);
    const assignment = body(name);
    this.pending.push("var "+name+" as "+kind);
    if (assignment) this.pending.push(assignment);
    return name;
  }
  checkParameterSpelling(name?: string, declaration = false) {
    const conflict = this.declarations.find(d => d.first !== d.name &&
      (name === undefined || d.name === name || (declaration && d.first === name)));
    if (!conflict) return;
    // A lookup can fail partway through rendering. Report the owners of
    // this pair declared up to that point, excluding other case variants.
    const { first, name: other } = conflict;
    const owners = new Map<string,string>();
    for (const d of this.declarations) {
      const id = d.owner.toLowerCase();
      if ((d.name === first || d.name === other) && !owners.has(id)) owners.set(id,d.owner);
    }
    const repeated = [...owners].filter(([id]) =>
      [first,other].every(spelling => this.declarations.some(d => d.name === spelling && d.owner.toLowerCase() === id)));
    const signatures = repeated.map(([id]) => [...new Set(this.declarations
      .filter(d => d.owner.toLowerCase() === id && (d.name === first || d.name === other))
      .map(d => d.owner))].join("/"));
    const enclosing = this.procedure && owners.has(this.procedure.toLowerCase());
    const advice = repeated.length ? "Use the spelling declared by " + signatures.join(" and ") + "." +
      (enclosing && owners.size > 1 ? " Rename one parameter." : "") : enclosing
      ? "Rename one parameter." : "Rename one parameter or call the procedures in separate scripts.";
    throw Error(`Parameters ${first} and ${other} in ${[...owners.values()].join(" and ")} differ only in case. ${advice}`);
  }
  bound(name: string,kind: string) {
    const binding = this.parameters.get(name.toLowerCase());
    if (binding?.kind !== kind || binding.name !== name) {
      if (this.declarations.some(d => d.name === name && d.kind === kind)) this.checkParameterSpelling(name);
      throw Error("Unbound procedure parameter: "+name);
    }
    binding.referenced = true;
    return name;
  }
  allocate(v: Local<number | string>) {
    if (this.variables.has(v)) throw Error("Repeated declaration: " + v.hint);
    let name: string;
    if (this.namespace) {
      const index = this.variables.size + 1;
      name = this.namespace + (this.namespace === privatePrefix ? index : index.toString(36));
      if (name.length > 10) throw Error("Too many private variables in procedure " + this.procedure);
    } else {
      const lower = v.hint.toLowerCase();
      const hint = lower.startsWith(privatePrefix) || lower.startsWith(nestedPrefix) ? "v" + v.hint : v.hint;
      name = hint.slice(0,10);
      for (let i = 2; this.names.has(name.toLowerCase()); i++) name = hint.slice(0,10-String(i).length)+i;
    }
    this.names.add(name.toLowerCase());
    this.variables.set(v,name);
    return name;
  }
  lookup(v: Local<number | string>, writing = false) {
    const name = this.variables.get(v);
    if (!name) throw Error("Undeclared variable: " + v.hint);
    if (!writing) this.requireInitialized(name);
    this.referenced.add(v);
    return name;
  }
  needsDeclaration(v: Local<number | string>) {
    // A later statement can still reference a local declared inside a branch.
    return this.pending !== undefined || this.referenced.has(v);
  }
  parameter(name: string, kind: string, owner: string, supplied: boolean) {
    if (!identifier.test(name))
      throw Error("Invalid procedure parameter " + name + ". Use 1 to 20 letters, digits or underscores, starting with a letter.");
    const id = name.toLowerCase();
    if (reserved.has(id) || /^t20v[1-9]\d*$/.test(id) ||
        (id.startsWith(privatePrefix) && /^[1-9]\d*$/.test(id.slice(privatePrefix.length))) ||
        (id.startsWith(nestedPrefix) && /^[0-9a-f]{4}[0-9a-z]{1,2}$/.test(id.slice(nestedPrefix.length))))
      throw Error("Reserved procedure parameter name: " + name);
    const previous = this.parameters.get(id);
    this.declarations.push({ name, first: previous?.name ?? name, owner, kind });
    // A procedure can collect more declarations until a conflicting
    // reference, a type clash or the end of its body. Scripts stop at the first clash.
    if (previous && (previous.kind !== kind || (!this.procedure && previous.name !== name)))
      this.checkParameterSpelling(name,true);
    if (this.names.has(id) && previous?.kind !== kind)
      throw Error("Conflicting procedure parameter: " + name);
    const binding = previous ?? { name, kind, owners: new Map<string,string>(), assignments: 0, referenced: false };
    const ownerId = owner.toLowerCase();
    if (!binding.owners.has(ownerId)) binding.owners.set(ownerId,owner);
    if (supplied) binding.assignments++;
    if (previous) return false;
    this.parameters.set(id,binding);
    this.names.add(id);
    return true;
  }
}

const render = Symbol();
declare const valueType: unique symbol;
type PickType = { readonly pick: unique symbol };
type FilterType = { readonly filter: unique symbol };
export type Expr<T> = { readonly [render]: (scope: Scope, writing?: boolean) => string; readonly [valueType]: T; readonly precedence: number };
export type Numeric = number | Expr<number>;
export type Text = string | Expr<string>;
export type Test = Expr<boolean> & { inverse(): Test };
export type Target = Expr<PickType> & { readonly target: true; readonly childId?: string; readonly bootstrapSource?: true };
export type Filter = Expr<FilterType> & { readonly filter: true };
export type Field<T> = Expr<T> & { readonly writable: true };
export type Local<T> = Field<T> & { hint: string; kind: "number" | "string" };
export function expr<T>(emit: (scope: Scope) => string, precedence = 100): Expr<T> {
  return { [render]: emit, precedence } as Expr<T>;
}
export function destination(field: Field<unknown>,scope: Scope) {
  if (!field || typeof field !== "object" || field.writable !== true || typeof field[render] !== "function")
    throw Error("Expected a writable field, received " + describeInput(field));
  return field[render](scope,true);
}
export function writable<T>(emit: (scope: Scope,writing?: boolean) => string): Field<T> {
  return { ...expr<T>(emit), writable: true };
}
export function read(v: number | string | Expr<unknown>, scope: Scope, min = 0): string {
  if (typeof v === "string") return v ? '"'+literal(v)+'"' : '""';
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw Error("Invalid numeric constant");
    return String(v);
  }
  if (!v || typeof v !== "object" || typeof v[render] !== "function")
    throw Error("Expected a script expression, received " + describeInput(v));
  const code = v[render](scope);
  return v.precedence < min ? "("+code+")" : code;
}

export function checkTest(value: unknown, context: string): asserts value is Test {
  if (!value || typeof value !== "object" || !(render in value) || typeof value[render] !== "function" ||
      !("inverse" in value) || typeof value.inverse !== "function")
    throw Error(context + " — Expected a condition, received " + describeInput(value));
}

function operation<T>(op: string, rank: number, args: readonly (Text | Numeric)[]) {
  if (!args.length) throw Error("Missing operands");
  if (args.length === 1) return expr<T>(s => read(args[0]!,s),typeof args[0] === "object" ? args[0].precedence : 100);
  return expr<T>(s => args.map((v,i) => {
    const value = read(v,s,rank + (i > 0 && op !== " & " ? 1 : 0));
    // Classic treats a bare number in a text join as a variable name.
    // An identity operation can also reduce to a literal during rendering.
    return op === " & " && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) ? read(value,s) : value;
  }).join(op),rank);
}
// Drop only literal identities. Even an expression multiplied by zero
// may consume a draw or emit statements when it is evaluated.
export const sum = (...args: Numeric[]) => args.length ? operation<number>(" + ",30,withoutIdentity(args,0)) : 0;
export const subtract = (a: Numeric, ...rest: Numeric[]) => operation<number>(" - ",30,[a,...rest.filter(n => n !== 0)]);
export const multiply = <T extends Numeric[]>(...args: NonEmpty<T>) => operation<number>(" * ",40,withoutIdentity(args,1));
function withoutIdentity(args: Numeric[],identity: number) {
  const values = args.filter(value => value !== identity);
  return values.length || !args.length ? values : [identity];
}
export const divide = (a: Numeric,b: Numeric) => {
  if (b === 0) throw Error("Division by zero");
  return operation<number>(" / ",40,b === 1 ? [a] : [a,b]);
};
export const floor = (a: Numeric) => expr<number>(s => `round(${read(a,s)},0,-1)`);
export function format<T extends (Text | Numeric)[]>(...args: NonEmpty<T>) {
  return operation<string>(" & ",20,args.map(v => {
    if (typeof v !== "object" || v.precedence <= 20 || v.precedence === 100) return v;
    return expr<number>(s => s.temporary("part","number",name => name+" = "+read(v,s)));
  }));
}

export function select(test: Test,yes: Numeric,no: Numeric): Expr<number> {
  return expr(s => s.temporary("result","number",name => {
    const branch = (v: Numeric) => "  "+s.statement(() => name+" = "+read(v,s)).replaceAll("\n","\n  ");
    return "if ("+read(test,s)+") then\n"+branch(yes)+"\nelse\n"+branch(no)+"\nendif";
  }));
}
export const signed = (a: Numeric) => expr<string>(s => `signed(${read(a,s)})`);
export const trimStart = (value: Text,n: number) => {
  if (!integerInRange(n, 0)) throw Error("Invalid prefix length");
  return expr<string>(s => {
    const text = read(value,s);
    return `right(${text}, length(${text})-${n})`;
  });
};
export const compareText = (a: Text,b: Text) => expr<number>(s => `compare(${read(a,s)},${read(b,s)})`);
const opposite = { "=": "<>", "<>": "=", ">": "<=", "<": ">=", ">=": "<", "<=": ">" } as const;
function compare(a: Numeric, op: keyof typeof opposite, b: Numeric): Test {
  return {
    ...expr<boolean>(s => {
      const left = read(a,s), right = read(b,s);
      // Classic rejects a grouped expression on the right even when
      // the left is a literal. Evaluate arithmetic once at the test.
      const compound = right.startsWith("(") || (typeof b === "object" && b.precedence < 100);
      const rhs = compound ? s.temporary("rhs","number",name => name+" = "+right) : right;
      return `${left} ${op} ${rhs}`;
    }),
    inverse: () => compare(a, opposite[op], b),
  };
}
export const eq = (a: Numeric,b: Numeric) => compare(a,"=",b);
export const ne = (a: Numeric,b: Numeric) => compare(a,"<>",b);
export const gt = (a: Numeric,b: Numeric) => compare(a,">",b);
export const lt = (a: Numeric,b: Numeric) => compare(a,"<",b);
export const atLeast = (a: Numeric,b: Numeric) => compare(a,">=",b);
export const present = (a: Numeric) => ne(a,0);
export const absent = (a: Numeric) => eq(a,0);

export function local(hint: string): Local<number>;
export function local(hint: string, kind: "string"): Local<string>;
export function local(hint: string, kind: "number" | "string" = "number"): Local<number|string> {
  const ref: Local<number|string> = { ...writable<number|string>((s,writing) => s.lookup(ref,writing)), hint: key(hint), kind };
  return ref;
}

function target(path: (s: Scope) => string): Target {
  return { ...expr<PickType>(path), target: true };
}
export const self = target(() => "");
export const loading = expr<number>(() => "state.isload");
export const root = target(() => "root");
export const parent = target(() => "parent");
export const le = (a: Numeric,b: Numeric) => compare(a,"<=",b);
export const parens = (value: Numeric) => expr<number>(s => "("+read(value,s)+")");
export const hero = target(() => "hero");
export const master = target(() => "master");
export const anchor = target(() => "anchor");
export const focus = target(() => "focus");
export const hasFocus = expr<number>(() => "state.isfocus");
export const eachThing: Target = { ...target(s => s.current("eachthing")), bootstrapSource: true };
export const each = target(s => s.current("eachpick"));
export const linked = (p: Target,id: string) => target(s => `${prefix(p,s)}linkage[${key(id)}]`);
function heroChild(method: "child" | "childfound", id: string): Target {
  return { ...target(() => `hero.${method}[${thingId(id)}]`), childId: id };
}
export const child = (id: string) => heroChild("child", id);
export const find = (id: string) => heroChild("childfound", id);
export function prefix(p: Target,s: Scope) {
  if (!p || typeof p !== "object" || p.target !== true || typeof p[render] !== "function")
    throw Error("Expected a pick target, received " + describeInput(p));
  return p === self ? "" : read(p,s)+".";
}
export const declaredText = (id: string,p = self) => writable<string>((s,writing) => {
  if (writing) s.savedWrite(id);
  const path = `${prefix(p,s)}field[${key(id)}]`;
  s.bindField(path,"text");
  return path+".text";
});
export const displayName = (p: Target) => expr<string>(s => prefix(p,s)+"livename");
export const recordId = (p: Target) => expr<string>(s => prefix(p,s)+"idstring");
export const isMinion = expr<number>(() => "hero.isminion");
export const hasChild = (p: Target,id: string) => expr<number>(s => `${prefix(p,s)}childexists[${thingId(id)}]`);
export const tagValue = (p: Target,group: string,id: string) =>
  expr<number>(s => `${prefix(p,s)}tagis[${key(group)}.${key(id)}]`);
export const tagCount = (p: Target,group: string,id: string) =>
  expr<number>(s => `${prefix(p,s)}tagcount[${key(group)}.${key(id)}]`);
export const labelText = writable<string>(() => "@text");
export const macroValue = (name: string,id?: string) =>
  expr<number>(() => "#"+key(name)+"["+(id === undefined ? "" : key(id))+"]");
export const macroField = (name: string,id: string) =>
  writable<number>(() => "#"+key(name)+"["+key(id)+"]");

export type Selection = { id: string; chosen: Target; selected: Expr<number> };
export function selection(field: string,p = self): Selection {
  const id = key(field);
  return { id, chosen: { bootstrapSource: true, ...target(s => {
    if (p === self) s.selectionReads?.add(id);
    return `${prefix(p,s)}field[${id}].chosen`;
  }) }, selected: expr(s => `${prefix(p,s)}field[${id}].ischosen`) };
}

function filter(emit: (s: Scope) => string,precedence = 100): Filter {
  return { ...expr<FilterType>(emit,precedence), filter: true };
}
export const tagged = (group: string,id: string | number) => {
  if (typeof id === "number" && !integerInRange(id, 0)) throw Error("Invalid tag number");
  return filter(() => key(group)+"."+(typeof id === "number" ? String(id) : key(id)));
};
export const heroTagged = (group: string, id: string) => filter(() => "hero#"+key(group)+"."+key(id));
export const without = (group: string,id: string) => filter(() => "!"+key(group)+"."+key(id));
export const numericFilter = (id: string,test: (value: Numeric) => Test) =>
  filter(s => read(test(expr<number>(() => "fieldval:"+key(id))),s));
export const grouped = (v: Filter) => filter(s => "("+read(v,s)+")");
function combine(args: Filter[],op: string,rank: number) {
  if (!args.length) throw Error("Empty pick filter");
  if (args.length === 1) return args[0]!;
  return filter(s => args.map(a => read(a,s,rank)).join(op),rank);
}
export const matchAll = <T extends Filter[]>(...args: NonEmpty<T>) => combine(args," & ",20);
export const matchAny = <T extends Filter[]>(...args: NonEmpty<T>) => combine(args," | ",10);

export const timing = expr<string>(() => "state.timing");
export const isRoot = expr<number>(() => "isroot");
export const uppercase = (text: Text) => expr<string>(s => "uppercase("+read(text,s)+")");
export const definition = (id: string) => target(() => "state.thing["+thingId(id)+"]");
export const minion = (id: string) => target(() => "hero.minion["+key(id)+"]");
export const childFound = (p: Target,id: string) => target(s => prefix(p,s)+"childfound["+thingId(id)+"]");
export const childLives = (p: Target,id: string) => expr<number>(s => prefix(p,s)+"childlives["+thingId(id)+"]");
export const bootstrapped = (p: Target,id: string) => expr<number>(s => prefix(p,s)+"isbootstrap["+thingId(id)+"]");
// The number at the end of a tag, such as 5 in ClSpecWhen.5. Missing tags read as 0.
export const tagNumber = (p: Target,group: string) => expr<number>(s => prefix(p,s)+"tagvalue["+key(group)+".?]");
export const tagMaximum = (p: Target,group: string) => expr<number>(s => prefix(p,s)+"tagmax["+key(group)+".?]");
export const tagList = (p: Target,group: string,separator: Text,names = false) =>
  expr<string>(s => prefix(p,s)+(names ? "tagnames" : "tagids")+"["+key(group)+".?,"+read(separator,s)+"]");
export const limit = (op: "maximum" | "minimum",a: Numeric,b: Numeric) =>
  expr<number>(s => op+"("+read(a,s)+","+read(b,s)+")");
export const offset = (index: Numeric,stride: number,delta: number) => {
  if (!Number.isSafeInteger(stride) || !Number.isSafeInteger(delta)) throw Error("Invalid offset");
  return expr<number>(s => (stride === 1 ? "" : stride+"*")+read(index,s,41)+(delta < 0 ? delta : "+"+delta),30);
};
