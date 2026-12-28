import { checkObject, describeInput } from "./identity";

// A handle cannot be constructed or copied with object spread.
// At runtime the compiler keeps the original object for identity checks.
export declare class Node<T> {
  protected readonly data: T;
  private constructor();
}

export type Component<K extends string = string, C extends string = string> = Readonly<{ type: K; component: C }>;
export type Filter<K extends string = string> = Readonly<{ type: K; group: string; tag: string; exclude?: boolean }>;
export type Collection<K extends string = string> = Component<K> & Readonly<{
  menu?: string; filters?: readonly Filter<K>[]; minion?: Minion; gizmo?: Gizmo;
}>;
export type Minion = Readonly<{
  id: string;
  race?: string | Readonly<{ input: Node<DefinitionChoice<"race">>; directSpeeds: readonly string[] }>;
}>;
export type DefinitionFilter = Readonly<{
  groups?: Readonly<Record<string, readonly string[]>>;
  exclude?: readonly Readonly<{ group: string; tag: string }>[];
}>;
export type DefinitionChoice<K extends string = string> =
  Readonly<{ kind: "definitionChoice"; component: string; recordType: K }> & DefinitionFilter;
export type NativeRecord<K extends string = string, C extends string = string> =
  Readonly<{ kind: "definition"; id: string; displayName?: string; recordType: K; component: C }>;
export type Gizmo = Readonly<{ entity: string; contents: readonly NativeRecord[] }>;
export type Feature<K extends string = string> = Readonly<{
  kind: "grant"; id: string; recordType?: K; properties?: Readonly<Record<string, string>>;
  special?: never;
}>;

export function component<K extends string, C extends string = string>(type: K, id: C): Component<K, C> {
  return { type, component: id };
}

export function record<K extends string, C extends string = string>(source: Component<K, C>, id: string, displayName?: string): NativeRecord<K, C> {
  checkObject(source, "Record component");
  if (typeof source.type !== "string" || !source.type || typeof source.component !== "string" || !source.component)
    throw Error("Expected a record component");
  if (typeof id !== "string" || !id.trim()) throw Error("Expected a Hero Lab ID for record, received " + describeInput(id));
  return { kind: "definition", recordType: source.type, component: source.component, id, ...(displayName && { displayName }) };
}
