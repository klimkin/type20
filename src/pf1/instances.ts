import { grantStages } from "./timing";
import { checkShape } from "../compiler/identity";
import { identifier } from "./validation";
import type { Instance } from "../adjustment";
import type { Bootstrap } from "../compiler/document";

export function instances(id: string, entries: readonly Instance[]): Bootstrap[] {
  identifier(id);
  if (!entries.length) throw Error("Invalid activation instances");
  const seen = new Set<number>();
  return entries.map(entry => {
    checkShape(entry, { value: "value", label: "string" }, "Activation instance");
    const { value, label } = entry;
    if (!Number.isSafeInteger(value) || seen.has(value)) throw Error("Expected distinct integer parameters");
    if (!label.trim()) throw Error("Empty instance label");
    seen.add(value);
    return ["bootstrap", { thing: id },
      ["containerreq", grantStages.conditional, "fieldval:pIsOn <> 0"],
      ["assignval", { field: "abValue2", value }],
      ["assignval", { field: "actName", value: label }]];
  });
}
