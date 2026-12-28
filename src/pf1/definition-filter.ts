import type { DefinitionChoice } from "../compiler/references";
import { definitionGroups } from "../compiler/queries";
import { grouped, matchAny, tagged, without, type Filter } from "./expressions";
import { identifier } from "./validation";

// Menus need a component clause. Native draws already select the component.
export function definitionCriteria(input: DefinitionChoice) {
  const clauses: Filter[] = [];
  for (const [key,tags] of definitionGroups(input)) {
    if (!tags.length) throw Error("Empty definition filter");
    const terms = tags.map(tag => tagged(identifier(key),identifier(tag)));
    clauses.push(terms.length === 1 ? terms[0]! : grouped(matchAny(...terms)));
  }
  for (const { group,tag } of input.exclude ?? []) clauses.push(without(identifier(group),identifier(tag)));
  return clauses;
}
