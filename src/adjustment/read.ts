import type { Amount, PickRef, ThingRef } from "../adjustment";
import { node } from "./nodes";

// Native field and tag access belong behind the named Pathfinder helpers.
export const definitionValue = (target: ThingRef, field: string): Amount => node({ kind: "definitionValue", target, field });
export const tagMax = (target: PickRef | ThingRef, group: string): Amount => node({ kind: "tagMax", target, group });
