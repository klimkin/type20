import { gizmo, inGizmo, procedure, record, type PolyForm } from "../adjustment";
import { components } from "./components";
import { formAttacks } from "./natural-attacks";

export function polyForm(settings: Omit<PolyForm, "gizmo">) {
  const form: PolyForm = { ...settings, gizmo: gizmo("PolyForm") };
  return {
    polyForm: form,
    races: inGizmo(form.gizmo, components.races),
    naturalAttacks: formAttacks(form),
  } as const;
}

export function beastShape(rank: 1 | 2 | 3 | 4) {
  if (![1, 2, 3, 4].includes(rank)) throw Error("Invalid Beast Shape rank");
  return polyForm({
    source: record(components.adjustments, `pBeasShap${rank}`),
    procedures: {
      abilities: procedure(`Pha1BeaSh${rank}`),
      modifiers: procedure(`Pha2BeaSh${rank}`),
      eligibility: procedure(`Pha3BeaSh${rank}`),
    },
    duration: "1 min./level",
  });
}
