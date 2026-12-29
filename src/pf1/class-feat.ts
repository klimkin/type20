import { checkShape, thingId } from "../compiler/identity";
import { heroTagged } from "../compiler/expressions";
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
type ClassFeat = { id: string; class: GrantingClass; feat: CatalogRecord<"Feat"> };

export function classFeat(spec: ClassFeat): readonly [CatalogRecord<"Feat">, CatalogRecord<"Mechanics">] {
  checkShape(spec, { id: "string", class: "value", feat: "value" }, "Class feat");
  const { feat, class: source, id } = spec;
  requireKind(source, "class");
  const classTag = lookup(levels, source.id, "granting class");
  requireKind(feat, "feat");
  if (feat.component !== "Feat" || !feat.identity) throw Error("Expected an authored feat");
  const { name, sources } = feat.identity;
  // One hero-wide condition avoids granting a copy for each level.
  // Hide only the granted copy from the manual feat chooser.
  return [{ ...feat, tags: [...feat.tags ?? [], tag("Helper", "Helper")] }, {
    component: "Mechanics",
    identity: { id: thingId(id), name: classTag + " - " + name, ...(sources && { sources }) },
    grants: [{
      ...grantLink("record", feat),
      condition: { stage: grantStages.conditional, test: heroTagged("Classes", classTag) },
    }],
  }];
}
