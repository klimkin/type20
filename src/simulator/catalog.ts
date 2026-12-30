import type { Fields } from "./expressions";
import type { Evaluation } from "./schedule";

// Program identifiers are case insensitive. Preserve the declaration's
// spelling in the package and in diagnostics.
export function procedureBody(procedures: ReadonlyMap<string,string>, id: string) {
  if (procedures.has(id)) return procedures.get(id);
  const key = id.toLowerCase();
  for (const [name, body] of procedures) if (name.toLowerCase() === key) return body;
  return undefined;
}

// Build tools and the legacy test harness supply parsed records. They
// share scheduling logic without making the runtime depend on a parser.
export interface ScriptRecord {
  text: string;
  attributes: Record<string, string>;
  readonly procedures: ReadonlyMap<string, string>;
  attr(key: string): string;
  all(tag: string): ScriptRecord[];
}

export type Definition = {
  id: string;
  name: string;
  component: string;
  defaults: Fields;
  tags: string[];
  requirements: { message: string; script: string }[];
  grants: { id: string; tags: string[]; fields: Fields; condition?: string }[];
  children?: string[];
  targets: string[];
  weaponFilters?: string[];
  events: Evaluation[];
  document: number;
  error?: string;
};

export type RulePackage = {
  version: 2;
  revision: string;
  powers?: import("./magic").Powers;
  spells?: import("./magic").SpellList;
  progression?: import("./advancement").Progression;
  definitions: Definition[];
  procedures: [string, string][][];
  tags: string[];
};
