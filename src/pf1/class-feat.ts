import { checkShape, type NonEmpty, thingId } from "../compiler/identity";
import { heroTagged, matchAny } from "../compiler/expressions";
import { tag, type CatalogRecord } from "../compiler/records";
import { grantStages } from "./timing";
import { grantLink } from "./grants";
import { classes } from "./references";
import { lookup, requireKind } from "./validation";

// Only classes with a known level tag can drive an automatic grant.
// Class helpers and level tags are separate Hero Lab identifiers.
const levels = {
  [classes.cleric.id]: "Cleric",
  [classes.druid.id]: "Druid",
  [classes.rogue.id]: "Rogue",
};
type GrantingClass = Extract<(typeof classes)[keyof typeof classes], { id: keyof typeof levels }>;
type ClassFeat = {
  id: string;
  feat: CatalogRecord<"Feat">;
  class?: GrantingClass;
  classes?: readonly GrantingClass[];
};
type Eligibility<T extends readonly GrantingClass[]> =
  | { class: GrantingClass; classes?: never }
  | { classes: NonEmpty<T>; class?: never };

export function classFeat<const T extends readonly GrantingClass[]>(
  spec: ClassFeat & Eligibility<T>,
): readonly [CatalogRecord<"Feat">, CatalogRecord<"Mechanics">] {
  checkShape<ClassFeat>(spec, { id: "string", class: "value?", classes: "array?", feat: "value" }, "Class feat");
  const { feat, id } = spec;
  if (spec.class !== undefined && spec.classes !== undefined) throw Error("Specify either class or classes");
  const eligible = spec.class === undefined ? spec.classes : [spec.class];
  if (!eligible?.length) throw Error("Expected at least one granting class");
  const classTags = new Set<string>();
  for (const source of eligible) {
    requireKind(source, "class");
    classTags.add(lookup(levels, source.id, "granting class"));
  }
  const tags = [...classTags];
  requireKind(feat, "feat");
  if (feat.component !== "Feat" || !feat.identity) throw Error("Expected an authored feat");
  const { name, sources } = feat.identity;
  // One hero-wide condition avoids granting a copy per level or matching class.
  // Hide only the granted copy from the manual feat chooser.
  return [{ ...feat, tags: [...feat.tags ?? [], tag("Helper", "Helper")] }, {
    component: "Mechanics",
    identity: { id: thingId(id), name: tags.join(" or ") + " - " + name, ...(sources && { sources }) },
    grants: [{
      ...grantLink("record", feat),
      condition: { stage: grantStages.conditional, test: matchAny(...tags.map(t => heroTagged("Classes", t))) },
    }],
  }];
}
