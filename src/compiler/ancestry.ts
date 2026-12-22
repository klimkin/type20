import { evaluate, key } from "./records";
import type { ThingPart } from "./document";

export type HitDiceScaling = {
  armor?: boolean; spellcasting?: boolean; ability?: string;
  innateSkills?: readonly string[]; spellSource?: string; resistanceBase?: number;
};

export function scaleByHitDice(scale: HitDiceScaling) {
  const scripts: ThingPart[] = [];
  const enabled = "doneif (tagis[Helper.SpcDisable] <> 0)";
  if (scale.resistanceBase !== undefined) {
    scripts.push(evaluate({ phase: "PostLevel", index: 2 }, `${enabled}
var sr as number
sr = ${scale.resistanceBase} + #totallevelcount[]
#applysr[sr]`));
  }
  scripts.push(evaluate({ phase: "First" }, [
    enabled, "var val as number", "foreach pick in hero from BaseRace",
    "  val = eachpick.field[rHitDice].value",
    ...(scale.armor ? ["  eachpick.field[rAC].value += val"] : []),
    ...(scale.spellcasting ? ["  eachpick.field[rSpCastLev].value = val"] : []),
    "  break", "nexteach",
    ...(scale.ability ? [`#applyvalue[${key(scale.ability)}, val]`] : []),
    ...(scale.innateSkills ?? []).map(skill => `#skillinnate[${key(skill)}] += val`),
    ...(scale.spellSource ? [`foreach pick in hero from BaseSpell where "Subtype.${key(scale.spellSource)}"`,
      "  eachpick.field[sCL].value = val", "nexteach"] : []),
  ].join("\n")));
  return scripts;
}

export function racialImprovements(improve: Record<string, number>, skills: readonly string[]) {
  const lines = [
    ...Object.entries(improve).map(([id,n]) => `hero.child[${key(id)}].field[abImprove].value = ${n}`),
    ...skills.map(skill => `#skillinnate[${key(skill)}] += field[rHitDice].value`),
  ];
  return lines.length ? [evaluate({ phase: "First" }, lines.join("\n"))] : [];
}

export type Requirement =
  | { message: string; masterHas: string }
  | { message: string; companion: string }
  | { message: string; raceGroup: string };

export function requirement(req: Requirement): ThingPart {
  const test = "masterHas" in req ? `master.childexists[${key(req.masterHas)}]`
    : "companion" in req ? `hero.tagis[CompAvail.${key(req.companion)}]`
    : `hero.tagis[RaceGroup.${key(req.raceGroup)}]`;
  return ["exprreq", { message: req.message }, test + " <> 0"];
}

export function companionAdvancement(level: number) {
  if (!Number.isSafeInteger(level) || level < 1) throw Error("Invalid companion level");
  return { timing: { phase: "First" as const, priority: 502 },
    test: `(fieldval:anCompLev >= ${level}) & (!Hero.AltAnimAdv)` };
}
