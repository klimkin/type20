// The editor XML omits these limits. Keep them with the catalog for
// saved-character checks, even if a caller copies it with object spread.
const key = Symbol("purchase ranges");
type Range = { id: string; min: number; max: number };

export function withRanges<T extends object>(file: T, ranges: readonly Range[]): T {
  return { ...file, [key]: ranges };
}

export function purchaseRanges(file: object): readonly Range[] {
  return (file as { [key]?: readonly Range[] })[key] ?? [];
}
