import { evaluate, key } from "./records";
import { literal } from "./plan";
import type { ThingPart } from "./document";

export type CheckChange = {
  amount: number; stacking: string; targets: readonly string[];
  concentration?: boolean; spellResistance?: boolean; abilityNote?: string;
};

export function checkModifiers(spec: CheckChange): ThingPart[] {
  const plus = spec.amount > 0;
  const op = plus ? "bonus" : "penalty";
  const field = (plus ? "Bon" : "Pen") + key(spec.stacking);
  const header = `doneif (tagis[Helper.SpcDisable] <> 0)
doneif (field[pIsOn].value = 0)
var ${op} as number
${op} = field[pAdjust].value`;
  const scripts: ThingPart[] = [];
  // Spell resistance checks are initialized at Final/10000.
  if (spec.spellResistance) scripts.push(evaluate({ phase: "Final", priority: 10100, index: 2 }, `${header}
foreach pick in hero from Spellcast
  eachpick.field[cOverSplRs].value += ${op}
nexteach`));
  scripts.push(evaluate({ phase: "PreLevel", priority: 10100 }, [
    header,
    ...spec.targets.map(id => `#apply${op}[${field}, hero.child[${key(id)}], ${op}]`),
    ...(spec.concentration ? [`herofield[tConcCheck].value += ${op}`] : []),
    ...(spec.abilityNote ? [
      ...(plus ? [] : ["var amount as number"]), "var sText as string",
      ...(plus ? [] : ["amount = 0 - penalty"]),
      `sText = "${plus ? "+" : "-"}" & ${plus ? op : "amount"} & " ${literal(spec.abilityNote)}"`,
      "foreach pick in hero from BaseAttr", "  #situational[each, sText, field[thingname].text]", "nexteach",
    ] : []),
  ].join("\n")));
  return scripts;
}

export function casterWeapon(id: string, weapon: string, maneuvers: readonly string[], prefix: string) {
  const focus = `perform hero.child[${key(weapon)}].setfocus`;
  const enabled = "doneif (field[pIsOn].value = 0)";
  const affected = "DescInfo."+key(id);
  const scripts = [
    evaluate({ phase: "PostLevel", priority: 10001 }, `${enabled}
var cl as number
cl = field[pAdjust].value
if (field[pChosen].ischosen <> 0) then
  perform field[pChosen].chosen.pulltags[RanAttOver.?]
  perform field[pChosen].chosen.pulltags[CMBOver.?]
endif
${focus}
perform focus.pushtags[RanAttOver.?]
focus.field[wSizeMod].value = 0
#extradamage[focus, " x " & cl, ""]
${maneuvers.map(m => `perform hero.child[${key(m)}].assign[${affected}]`).join("\n")}
var modifier as number
modifier = cl - hero.child[Maneuver].field[tManSize].value - hero.child[Attack].field[tAtkBase].value
foreach pick in hero from ManType where "${affected}"
  perform eachpick.pushtags[CMBOver.?]
  eachpick.field[livename].text = "${literal(prefix)}" & eachpick.field[name].text
  if (modifier > 0) then
    #applybonus[cmbBonus, eachpick, modifier]
  else
    #applypenalty[cmbPenalty, eachpick, modifier]
  endif
nexteach`),
    evaluate({ phase: "Final", priority: 500010, index: 2 }, `${enabled}
doneif (field[pChosen2].ischosen = 0)
${focus}
perform focus.delete[wType.?]
perform field[pChosen2].chosen.pulltags[wType.?]
perform focus.pushtags[wType.?]
focus.field[wFixRanDam].text = field[pChosen2].chosen.field[wDamNoATbl].arraytext[0]`),
  ];
  const condition = { timing: { phase: "First" as const, priority: 400 }, test: "fieldval:pIsOn <> 0" };
  return { scripts, grants: [{ id: weapon, condition }] };
}
