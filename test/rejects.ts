import { expect } from "bun:test";

// docs/commands.md. Only an authored diagnostic can satisfy an invalid
// input test, even when the rule context would match the pattern.
export function rejects(build: () => unknown, problem: RegExp) {
  let error: unknown;
  try { build(); } catch (e) { error = e; }
  expect(error).toBeInstanceOf(Error);
  for (let cause = error; cause !== undefined;) {
    if (!(cause instanceof Error) || cause.constructor !== Error) throw cause;
    cause = cause.cause;
  }
  expect((error as Error).message).toMatch(problem);
}
