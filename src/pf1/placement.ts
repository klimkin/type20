export function adjustmentTag(placement: "conferred" | "spell" | undefined) {
  return placement === "conferred" ? "AdjConfer" : "AdjSpell";
}
