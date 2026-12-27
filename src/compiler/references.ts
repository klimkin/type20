export type Component<K extends string = string, C extends string = string> = Readonly<{ type: K; component: C }>;
export type Filter<K extends string = string> = Readonly<{ type: K; group: string; tag: string; exclude?: boolean }>;
export type Collection<K extends string = string> = Component<K> & Readonly<{
  menu?: string; filters?: readonly Filter<K>[]; minion?: Minion; gizmo?: Gizmo;
}>;
export type Minion = Readonly<{
  id: string;
  race?: string | Readonly<{ input: DefinitionChoice<"race">; directSpeeds: readonly string[] }>;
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
