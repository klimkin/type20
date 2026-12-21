import { readingForm } from "./reading";

// Results are grouped by target and amount. Two +1 uses stay separate from a +2.
const suits = ["Hammer", "Key", "Shield", "Book", "Star", "Crown"];
const counts = [1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0];
const cells = suits.flatMap((suit, i) => ["+1", "+2", "-1"].map((amount, j) => ({
  name: suit + " " + amount, count: counts[i * 3 + j]!,
})));

export default readingForm({
  title: "Enter counts by suit   /   +1 uses     +2 uses     -1 ongoing",
  cells, maximum: 9, codes: false,
  script: picks => `var ready as number
var minus as number
var total as number
var mode as string
mode = "OFF"
if (field[pIsOn].value <> 0) then
  mode = "ON"
endif
${picks.map((pick, i) => `${["ready", "ready", "minus"][i % 3]} += ${pick}.field[pAdjust].value`).join("\n")}
total = ready + minus
field[livename].text = mode & " " & total & "/9 cards"
if (total = 9) then
  field[livename].text = mode & " " & ready & " ready " & minus & " penalties"
  if (minus = 1) then
    field[livename].text = mode & " " & ready & " ready 1 penalty"
  endif
endif`,
});
