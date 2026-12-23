import type { ThingPart,DataEntry } from "./document";
import { Scope, read, key, absent, compareText, present, type Test, type Text, type Target, type Selection } from "./expressions";
import { renderEffects, type Procedure, type Effects } from "./effects";

const stages = {
  initialize: { phase: "First" },
  activation: { phase: "First", priority: 300 },
  beforeCompanion: { phase: "First", priority: 497 },
  companion: { phase: "First", priority: 501 },
  prepare: { phase: "PreLevel" },
  equipment: { phase: "PreLevel", priority: 5000 },
  occupancy: { phase: "PreLevel", priority: 10010 },
  checks: { phase: "PreLevel", priority: 10100 },
  level: { phase: "PostLevel" },
  scaling: { phase: "PostLevel", priority: 10000 },
  combat: { phase: "PostLevel", priority: 10001 },
  abilities: { phase: "PostLevel", priority: 19000 },
  attributes: { phase: "PostAttr", priority: 10000 },
  finish: { phase: "Final", priority: 10000 },
  resistanceChecks: { phase: "Final", priority: 10100 },
  damage: { phase: "Final", priority: 500010 },
  summary: { phase: "Render", priority: 10000 },
  display: { phase: "Render", priority: 150000 },
};
export type Stage = keyof typeof stages;
type Options = { index?: number; before?: string };
export type Program =
  | { kind: "run"; stage: Stage; body: Effects; options: Options }
  | { kind: "require"; message: string; test: Test }
  | { kind: "prerequisite" | "validate"; message: string; tests: readonly Test[]; index?: number; summary?: string; priority?: number };

export const on = (stage: Stage,body: Effects,options: Options = {}): Program => ({ kind: "run",stage,body,options });
export const requireThat = (message: string,test: Test): Program => ({ kind: "require",message,test });
export const prerequisite = (message: string,...tests: Test[]): Program => ({ kind: "prerequisite",message,tests });
export const validate = (message: string,tests: readonly Test[],options: { index?: number; summary?: string; priority?: number } = {}): Program =>
  ({ kind: "validate",message,tests,...options });
export const required = (field: Selection,message: string,index?: number,...unless: Test[]) =>
  validate(message,[...unless,present(field.selected)],index === undefined ? {} : { index });
export function distinct(fields: readonly Selection[],name: (pick: Target) => Text,
  message: (first: number,second: number) => string,options: { start?: number; sequential?: boolean; reverseFirst?: boolean } = {}) {
  const { start,sequential,reverseFirst } = options;
  const rules: Program[] = [];
  fields.forEach((b,j) => fields.slice(0,j).forEach((a,i) => {
    const order = reverseFirst && !rules.length ? [b,a] as const : [a,b] as const;
    rules.push(validate(message(i,j),[
      ...(sequential ? [absent(b.selected)] : order.map(p => absent(p.selected))),
      present(compareText(name(order[0].chosen),name(order[1].chosen))),
    ],start === undefined ? {} : { index: start+rules.length }));
  }));
  return rules;
}

function indices(explicit: (number | undefined)[],offset = 0) {
  const used = new Set<number>();
  for (const id of explicit) {
    if (id === undefined) continue;
    if (!Number.isSafeInteger(id) || id <= offset || used.has(id)) throw Error("Invalid or duplicate script index: "+id);
    used.add(id);
  }
  let next = offset+1;
  return (id?: number) => {
    if (id !== undefined) return id;
    while (used.has(next)) next++;
    return next++;
  };
}

export function compilePrograms(programs: readonly Program[],offset = 0,guards: readonly string[] = []): ThingPart[] {
  const evaluation = indices(programs.map(p => p.kind === "run" ? p.options.index : undefined),offset);
  const validation = indices(programs.map(p => p.kind === "validate" ? p.index : undefined));
  return programs.map((rule): ThingPart => {
    const s = new Scope();
    if (rule.kind === "run") {
      const { before } = rule.options;
      const id = evaluation(rule.options.index);
      const timing = { ...stages[rule.stage],...(id !== 1 || rule.options.index ? { index: id } : {}) };
      const body = [...guards,renderEffects(rule.body,s)].join("\n");
      return ["eval",timing,body,...(before ? [["before",{ name: before }] as const] : [])];
    }
    const { message } = rule;
    if (rule.kind === "require") return ["exprreq",{ message },read(rule.test,s)];
    if (!rule.tests.length) throw Error("Empty validation: "+message);
    const code = rule.tests.map(t => s.statement(() => `validif (${read(t,s)})`)).join("\n");
    if (rule.kind === "prerequisite") return ["prereq",{ message },["validate",{},code]];
    const index = validation(rule.index);
    return ["evalrule",{ phase: "Validation",...(rule.priority !== undefined && { priority: rule.priority }),
      ...(index !== 1 && { index }),message,...(rule.summary && { summary: rule.summary }) },code];
  });
}

export function compileProcedure(p: Procedure): Extract<DataEntry,readonly ["procedure",...unknown[]]> {
  return ["procedure",{ id: key(p.id),...(p.context === "label" ? { scripttype: "label" } : { context: "pick" }) },renderEffects(p.body)];
}
