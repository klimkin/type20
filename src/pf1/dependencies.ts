import type { Action, Amount, Label, Predicate, Step } from "../adjustment";
import { timing } from "./timing";

// Pathfinder timing.xml: class BAB is finalized at PostLevel 7500,
// attributes in Attributes and external skill ranks at PostAttr 11000.
// Damage is copied to specific weapons at PostAttr 15000.
export type Read = { step: Step; source: string } | undefined;
const phases = ["First", "PreLevel", "PostLevel", "PreAttr", "PostAttr", "Final", "Render"];
function later(a: Step, b: Step) {
  const [x, p] = timing[a], [y, q] = timing[b];
  return x === y ? p > q : phases.indexOf(x) > phases.indexOf(y);
}

function latest(a: Read, b: Read): Read {
  return !a || (b && later(b.step, a.step)) ? b : a;
}

export function reads(value: Amount | Label | Predicate): Read {
  if (typeof value !== "object") return;
  switch (value.kind) {
    case "macro": {
      switch (value.name) {
        case "levelcount": case "totallevelcount": case "BAB":
          return { step: "afterLevels", source: value.name };
        case "attrmod": case "attrbonus1": case "attrvalue":
          return { step: "abilityValue", source: value.name };
        case "skillranks": return { step: "afterAttributes", source: value.name };
      }
      return;
    }
    case "sourceLevel": return { step: "afterLevels", source: "sourceClassLevel" };
    case "stat":
      if (value.step === "attributeBonus") return { step: "abilityValue", source: "abilityScore" };
      if (value.step === "presentation" || value.step === "actorSummary")
        return { step: value.step, source: value.field };
      if (value.field === "aModBonus") return { step: "abilityValue", source: value.field };
      return;
    case "indexed": return latest(reads(value.stat), reads(value.index));
    case "plus": case "minus": case "times": case "minimum": case "maximum": case "compare":
      return latest(reads(value.left), reads(value.right));
    case "quotient": case "signed": case "numberText": return reads(value.value);
    case "sequence": return latest(reads(value.first), reads(value.count));
    case "join": return value.parts.map(reads).reduce(latest, undefined);
    case "any": case "all": return value.terms.map(reads).reduce(latest, undefined);
  }
}

export function schedule(step: Step, input: Read, id: string): Step {
  if (!input || !later(input.step, step)) return step;
  switch (step) {
    case "checks": case "damage":
      if (!later(input.step, "afterAttributes")) return input.step;
      break;
    case "conditionBonus": case "attributeBonus":
      if (!later(input.step, "afterLevels")) return input.step;
      break;
  }
  throw Error(`${id}: ${step} runs at ${timing[step].join(" ")} but ${input.source} needs ${timing[input.step].join(" ")} or later`);
}

export function dependencies(action: Action, guard: Read): Read {
  if ("amount" in action) return latest(guard, reads(action.amount));
  if ("label" in action) return latest(guard, reads(action.label));
  if (action.kind === "when") return latest(guard, reads(action.test));
  if ((action.kind === "mark" || action.kind === "unmark") && typeof action.tag !== "string")
    return latest(guard, reads(action.tag));
  return guard;
}
