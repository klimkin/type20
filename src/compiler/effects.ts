import type { Collection } from "./references";
import { checkDictionary, type NonEmpty } from "./identity";
import { checkCollection } from "./queries";
import {
  expr, matchAll, tagged, without, Scope, key, read, destination, prefix, writable, focus, checkTest, type Expr, type Numeric, type Text, type Target,
  type Local, type Field, type Filter, type Test,
} from "./expressions";

const emit = Symbol();
export type Effect = { readonly [emit]: (scope: Scope) => string; readonly declares?: Local<number|string> };
export type Effects = readonly Effect[];
export function effect(fn: (scope: Scope) => string): Effect { return { [emit]: fn }; }
export function renderEffects(body: Effects, scope = new Scope()): string {
  if (!Array.isArray(body)) throw Error("Expected a list of program effects");
  const lines = body.map(action => scope.statement(() => {
    if (typeof action?.[emit] !== "function") throw Error("Expected a program effect");
    return action[emit](scope);
  }));
  return lines.filter((line,i) => {
    const local = body[i]!.declares;
    return line && (!local || scope.needsDeclaration(local));
  }).join("\n");
}
export const sequence = (body: Effects) => effect(s => renderEffects(body,s));
const indent = (code: string) => "  "+code.replaceAll("\n","\n  ");
export const declare = (v: Local<number|string>): Effect => ({
  declares: v, [emit]: s => `var ${s.allocate(v)} as ${v.kind}`,
});
function assign(dest: Field<number|string>, op: string, value: number | string | Expr<number|string>) {
  return effect(s => {
    const name = destination(dest,s);
    const code = name+" "+op+" "+read(value,s);
    s.assigned(name,op !== "=");
    return code;
  });
}
export const set = <T extends number|string>(dest: Field<T>, value: NoInfer<T> | Expr<NoInfer<T>>) =>
  assign(dest,"=",value);
export const decrease = (dest: Field<number>,value: Numeric) => assign(dest,"-=",value);
export const increase = (dest: Field<number>, value: Numeric) => assign(dest,"+=",value);
export const append = (dest: Field<string>, value: Text) => assign(dest,"&=",value);
export const stopIf = (test: Test) => effect(s => `doneif (${read(test,s)})`);
export const stop = effect(s => { s.terminate(); return "done"; });
export const exitLoop = effect(s => { s.terminate(); return "break"; });
export const allowEdits = effect(s => { s.allowEdits(); return "trustme"; });
export type Branch = readonly [Test,Effects];
export function cases<const T extends readonly Branch[]>(branches: NonEmpty<T>,otherwise: Effects = [],compact = false) {
  if (!Array.isArray(branches) || !branches.length) throw Error("Expected at least one condition");
  for (const branch of branches) {
    if (!Array.isArray(branch) || branch.length !== 2 || !Array.isArray(branch[1]))
      throw Error("Expected a condition and a list of program effects");
    checkTest(branch[0],"Program branch");
  }
  if (!Array.isArray(otherwise)) throw Error("Expected a list of fallback effects");
  return effect(s => {
    // An elseif can skip its own test, but it cannot skip an earlier
    // temporary assignment. Keep such setup inside the preceding else.
    const parents: string[][] = [];
    const paths = s.alternatives();
    let lines: string[] = [];
    for (const [test, body] of branches) {
      const { setup, code } = s.prepare(() => read(test, s));
      if (lines.length && setup.length) {
        parents.push(lines);
        lines = [];
      }
      const keyword = !lines.length ? "if " : compact ? "elseif" : "elseif ";
      lines.push(...setup, `${keyword}(${code}) then`, indent(paths.path(() => renderEffects(body, s))));
    }
    if (otherwise.length) {
      lines.push("else", indent(paths.path(() => renderEffects(otherwise, s))));
      paths.merge();
    }
    while (parents.length) lines = [...parents.pop()!, "else", indent([...lines, "endif"].join("\n"))];
    return [...lines, "endif"].join("\n");
  });
}
export const when = (test: Test, yes: Effects, no?: Effects) => cases([[test,yes]],no);
export const choose = <T extends number|string>(dest: Field<T>,test: Test,yes: NoInfer<T> | Expr<NoInfer<T>>,no: NoInfer<T> | Expr<NoInfer<T>>) =>
  when(test,[set(dest,yes)],[set(dest,no)]);
export type Query = string | Collection;
function iterate(source: Query,body: Effects,filter: Filter | undefined,definitions: boolean) {
  const from: Collection = typeof source === "string" ? { type: "pick",component: source } : source;
  checkCollection(from);
  if ((from.minion && from.gizmo) || (definitions && (from.minion || from.gizmo))) throw Error("Invalid query scope");
  const owner = from.gizmo ? "gizmo" : from.minion ? `hero.minion[${key(from.minion.id)}]` : "hero";
  const filters = (from.filters ?? []).map(f => (f.exclude ? without : tagged)(f.group,f.tag));
  if (filter) filters.push(filter);
  const prefix = definitions ? "thing in" : "pick in "+owner+" from";
  return effect(s => {
    const where = filters.length ? ' where "' + read(matchAll(...filters),s) + '"' : "";
    return `foreach ${prefix} ${key(from.component)}${where}\n${loopBody(body,s)}\nnexteach`;
  });
}
const loopBody = (body: Effects,s: Scope) => indent(s.alternatives().path(() => renderEffects(body,s)));
export const forEachPick = (source: Query,body: Effects,filter?: Filter) => iterate(source,body,filter,false);
// Hero Lab evaluates the text as a tag expression for each pick.
export const forEachPickWhere = (component: string,expression: string,body: Effects) =>
  effect(s => `foreach pick in hero from ${key(component)} where ${expression}\n${loopBody(body,s)}\nnexteach`);
export const forEachThing = (source: Query,body: Effects,filter?: Filter) => iterate(source,body,filter,true);
export const concentrate = (p: Target) => effect(s => "perform "+prefix(p,s)+"setfocus");
export const assignTag = (p: Target,group: string,id: string) =>
  effect(s => `perform ${prefix(p,s)}assign[${key(group)}.${key(id)}]`);
export const assignText = (p: Target,value: Text) => effect(s => `perform ${prefix(p,s)}assignstr[${read(value,s)}]`);
export const removeTag = (p: Target,group: string,id?: string) =>
  effect(s => `perform ${prefix(p,s)}delete[${key(group)}.${id === undefined ? "?" : key(id)}]`);
export const collectTags = (p: Target,group: string) => effect(s => `perform ${prefix(p,s)}pulltags[${key(group)}.?]`);
export const giveTags = (p: Target,group: string) => effect(s => `perform ${prefix(p,s)}pushtags[${key(group)}.?]`);

type Argument = Target | { symbol: string } | { number: Numeric } | { text: Text };
function macroArgument(arg: Argument,s: Scope) {
  if ("target" in arg) return read(arg,s);
  if ("symbol" in arg) return key(arg.symbol);
  // Hero Lab splits arguments at embedded commas and cannot expand nested macros.
  const code = read("number" in arg ? arg.number : arg.text,s);
  if (!code.includes(",") && !/#\w+\[/.test(code)) return code;
  return s.temporary("macroArg","number" in arg ? "number" : "string",name => name+" = "+code);
}
export const macro = (name: string,args: Argument[],compact = false) =>
  effect(s => "#"+key(name)+"["+args.map(arg => macroArgument(arg,s)).join(compact ? "," : ", ")+"]");

export type Procedure = { id: string; context: "pick" | "label"; body: Effects };
type Signature = Record<string,"number"|"string">;
type ParametersOf<P extends Signature> = { [K in keyof P]: Field<P[K] extends "number" ? number : string> };
type ArgumentsOf<P extends Signature> = { [K in keyof P]: P[K] extends "number" ? Numeric : Text };

// Hero Lab passes procedure parameters by matching local names in caller and callee.
export function callable<P extends Signature>(id: string, signature: P) {
  checkDictionary(signature,"Procedure signature");
  const entries = Object.entries(signature);
  for (const [name,kind] of entries)
    if (kind !== "number" && kind !== "string") throw Error("Invalid procedure parameter type for "+name);
  if (new Set(entries.map(([name]) => name.toLowerCase())).size !== entries.length)
    throw Error("Duplicate procedure parameter");
  const parameters = Object.fromEntries(entries.map(([name,kind]) => [name,writable(s => s.bound(name,kind))])) as ParametersOf<P>;
  const bind = effect(s => entries.filter(([name,kind]) => s.parameter(name,kind))
    .map(([name,kind]) => `var ${name} as ${kind}`).join("\n"));
  function invoke(args: Partial<ArgumentsOf<P>> = {}, target?: Target) {
    checkDictionary(args,"Procedure arguments");
    return effect(s => renderEffects([bind,
      ...Object.entries(args).map(([name,v]) => {
        if (!Object.hasOwn(signature,name) || v === undefined) throw Error("Invalid procedure parameter: "+name);
        return effect(ctx => key(name)+" = "+read(v,ctx));
      }),
      ...(target ? [concentrate(target)] : []), effect(() => "call "+key(id)),
    ],s));
  }
  return { bind, parameters, invoke };
}

export function procedure<P extends Signature>(id: string,signature: P,
  build: (parameters: ParametersOf<P>,subject: Target) => Effects,context: Procedure["context"] = "pick") {
  const api = callable(id,signature);
  if (typeof build !== "function") throw Error("Expected a procedure callback");
  const body = build(api.parameters,focus);
  if (!Array.isArray(body)) throw Error("Expected a list of procedure effects");
  const definition: Procedure = { id: key(id), context, body: [api.bind,...body] };
  return { ...api, definition };
}

export const debug = (value: Text) => effect(s => "debug "+read(value,s));
export const call = (id: string) => effect(() => "call "+key(id));
export const forward = (group: string) => effect(() => "perform forward["+key(group)+".?]");
export const repeatWhile = (condition: Test,body: Effects) => effect(s => {
  const { setup, code } = s.prepare(() => read(condition,s));
  if (!setup.length) return "while ("+code+")\n"+loopBody(body,s)+"\nloop";
  // Recompute the condition inside the loop, including on the first pass.
  return "while (1 <> 0)\n"+indent([...setup, "if ("+code+") then",
    loopBody(body,s), "else", "  break", "endif"].join("\n"))+"\nloop";
});
export const forEachBootstrap = (source: Target,body: Effects,filter?: Filter) =>
  effect(s => "foreach bootstrap in "+read(source,s)+(filter ? ' where "'+read(filter,s)+'"' : "")+"\n"+loopBody(body,s)+"\nnexteach");
export function calculated<T extends number|string>(hint: string,kind: "number"|"string",
  build: (dest: Field<T>) => Effects) {
  return expr<T>(s => s.temporary(hint,kind,name => renderEffects(build(writable(() => name)),s)));
}
