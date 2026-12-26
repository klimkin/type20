import { lookup } from "./validation";

export function adjustmentTag(placement: "conferred" | "spell" = "spell") {
  return lookup({ conferred: "AdjConfer", spell: "AdjSpell" }, placement, "adjustment placement");
}
