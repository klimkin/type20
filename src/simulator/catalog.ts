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
  pools?: readonly import("./resources").PoolRule[];
  spells?: import("./magic").SpellList;
  spellTags?: readonly string[];
  metamagicEffects?: Readonly<Record<string,"extend" | "heighten" | "still" | "silent" | "quicken">>;
  progression?: import("./advancement").Progression;
  definitions: Definition[];
  procedures: [string, string][][];
  tags: string[];
};
