import type { Instance } from "../adjustment";
import type { Bootstrap } from "./document";

// One non-unique ability definition, one value and caption per bootstrap.
export const parameter = "field[abValue2].value";
export function instances(id: string, entries: readonly Instance[]): Bootstrap[] {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(id) || !entries.length) throw Error("Invalid activation instances");
  const seen = new Set<number>();
  return entries.map(({ value, label }) => {
    if (!Number.isSafeInteger(value) || seen.has(value)) throw Error("Expected distinct integer parameters");
    if (!label.trim()) throw Error("Empty instance label");
    seen.add(value);
    return ["bootstrap", { thing: id },
      ["containerreq", { phase: "First", priority: 500 }, "fieldval:pIsOn <> 0"],
      ["assignval", { field: "abValue2", value }],
      ["assignval", { field: "actName", value: label }]];
  });
}
