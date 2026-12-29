import type { Fields } from "./expressions";
import type { Evaluation } from "./schedule";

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
  grants: { id: string; tags: string[]; fields: Fields; conditional: boolean }[];
  events: Evaluation[];
  document: number;
  error?: string;
};

export type RulePackage = {
  version: 1;
  revision: string;
  definitions: Definition[];
  procedures: [string, string][][];
  tags: string[];
};
