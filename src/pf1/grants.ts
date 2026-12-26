import { link, recordId, tag, type Link } from "../compiler/records";
import { requireKind } from "./validation";

const benefits = ["ability", "classAbility", "feat", "language"] as const;
const innate = [...benefits, "subtype"] as const;
const equipment = [...benefits, "resource"] as const;

// A link's destination determines which records can be bootstrapped there.
// Keep these names until validation, before lowering the target to an ID.
const kinds = {
  ability: ["ability"],
  spell: ["spell"],
  innate,
  advancement: [...innate, "animalTrick"],
  record: [...equipment, "weapon"],
  equipment,
} as const;
type Destination = keyof typeof kinds;
export type GrantTarget<D extends Destination> = Link<(typeof kinds)[D][number]>;

function checkedGrant(destination: Destination, target: Link) {
  if (!target || typeof target === "string") return requireKind(target, ...kinds[destination]);
  if (!["grant", "definition", "reference"].includes(target.kind))
    throw Error("Expected an existing record to grant");
  if (target.kind === "grant") {
    if (target.special) throw Error("Expected an existing ability");
    // grant("id") carries the same information as a bare ID.
    if (!("recordType" in target)) {
      requireKind(target.id, ...kinds[destination]);
      return target;
    }
  }
  // Weapon initialization can run at First/495, before either condition.
  if (target.recordType === "weapon" && (destination === "equipment" || destination === "advancement")) {
    const condition = destination === "equipment" ? "equipment status" : "companion advancement";
    throw Error("Cannot grant " + target.id + " because weapons initialize before " + condition + " is known");
  }
  return requireKind(target, ...kinds[destination]);
}

export function grantLink<D extends Destination>(
  destination: D, target: GrantTarget<NoInfer<D>>, tags: Parameters<typeof link>[1] = [], values?: Parameters<typeof link>[2],
) {
  const ref = checkedGrant(destination, target);
  const properties = typeof ref !== "string" && ref.kind === "grant" ? ref.properties : undefined;
  const inherited = Object.entries(properties ?? {}).map(([group, value]) => tag(group, value));
  return link(recordId(ref), [...inherited, ...tags], values);
}
