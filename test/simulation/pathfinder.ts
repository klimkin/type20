import { prepare } from "type20/simulator/build";
import { evaluator } from "../../src/simulator/pathfinder";
export { stacked, type Character, type Entry } from "../../src/simulator/pathfinder";

export function pathfinder(...documents: string[]) {
  return evaluator(prepare("test", ...documents));
}
