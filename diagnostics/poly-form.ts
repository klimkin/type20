import { beastShapeRules } from "../rules/beast-shape";

export const outputName = "PolyForm-Probe";
export default beastShapeRules(rank => ({
  id: `pT20Poly${rank}`, name: `Type20 PolyForm - Beast Shape ${rank}`,
  help: "Select a native form in the wrench. Disable all other polymorph effects first.",
}));
