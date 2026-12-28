import { identityShape as recordShape } from "./compiler/records";

export * as program from "./program";
export { modifier, select } from "./dsl";
export type { Check, Effect, Guard, Modifier, Outcome, Row, Selector, Tracking, ActivationPolicy } from "./dsl";
export { standardTracker, type TrackerView, type TrackerEditor } from "./patterns/pool-form";
export { checkShape, integerInRange, type NonEmpty } from "./compiler/identity";
export { identityKeys } from "./compiler/records";
export const identityShape = Object.freeze({ ...recordShape });
