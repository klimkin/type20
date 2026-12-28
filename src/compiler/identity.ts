/// <reference types="bun" />

// The published entry points share this module. Resolve Bun's types from
// this package even when a consumer has no ambient types of its own.
export function integerInRange(value: unknown, minimum: number, maximum = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && minimum <= value && value <= maximum;
}

// Reject a known empty tuple at the call site. Keep computed arrays
// usable and let each builder validate their actual length at runtime.
export type NonEmpty<T extends readonly unknown[]> = T & (T["length"] extends 0 ? never : unknown);

export function requireValid(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

// Hero Lab Classic accepts 17 characters for thing IDs. Other names
// (including generated control identifiers) have separate constraints.
export function thingId(value: string) {
  requireValid(typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_]{0,16}$/.test(value),
    `Invalid Hero Lab ID: ${value} (expected a record ID of 1 to 17 characters)`);
  return value;
}

export function id(value: string) {
  requireValid(typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value), `Invalid Hero Lab ID: ${value}`);
}

export function literal(value: string) {
  requireValid(typeof value === "string" && /^[ -~]+$/.test(value) && !/["\\]|\]\]>/.test(value), `Unsafe script literal: ${value}`);
  return value;
}

export function validateIdentity(definition: { id: string; source: { name: string } }) {
  thingId(definition.id);
  literal(definition.source.name);
}

export function ruleLabel(id: string, name?: string) {
  return typeof name === "string" && name.trim() && name !== id ? `${name} (${id})` : id;
}

export function describeInput(value: unknown): string {
  if (typeof value === "function") return "function";
  if (typeof value === "string") return JSON.stringify(value.length > 80 ? value.slice(0, 77) + "..." : value);
  if (value === null || typeof value !== "object") return String(value);
  if (Array.isArray(value)) return value.length ? "array with " + value.length + " entries" : "[]";
  const entries = Object.entries(value).slice(0, 4).map(([key, item]) => {
    const shown = item !== null && typeof item === "object" ? (Array.isArray(item) ? "array" : "object") : describeInput(item);
    return key + ": " + shown;
  });
  return ("object {" + entries.join(", ") + "}").slice(0, 180);
}

export function checkDictionary(value: unknown, label: string) {
  if (typeof value !== "object" || !value ||
      (Object.getPrototypeOf(value) !== null && Object.getPrototypeOf(value) !== Object.prototype))
    throw Error(label + " — Expected a dictionary, received " + describeInput(value));
}

// Also check variables and spreads, which bypass excess-property checks.
export function checkObject(value: unknown, context: string): asserts value is object {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error(context + " — Expected an options object, received " + describeInput(value));
}

function checkOptions(value: object, allowed: readonly string[], context: string) {
  checkObject(value, context);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw Error(context + " — Unknown option: " + key + ", received " + describeInput((value as Record<string, unknown>)[key]));
  }
}

// Bun can compile a rule without type checking it. Tie the runtime keys,
// required fields and primitive checks to the same public options type.
// Domain checks (a named tag, a valid range, etc.) stay with the builder.
type ObjectKind<T> = string extends keyof T ? "dictionary" : number extends keyof T ? "dictionary" : "value" | "dictionary";
type Kind<T> = [T] extends [boolean] ? "boolean" : [T] extends [string] ? "string" :
  [T] extends [(...args: never[]) => unknown] ? "function" :
  [T] extends [readonly unknown[]] ? "array" :
  [T] extends [object] ? ObjectKind<T> : "value";
export type OptionShape<T> = {
  [K in keyof T]-?: undefined extends T[K] ? `${Kind<Exclude<T[K], undefined>>}?` : Kind<T[K]>;
};

export function checkShape<T extends object>(value: T, shape: OptionShape<NoInfer<T>>, context: string) {
  const keys = Object.keys(shape) as (keyof T & string)[];
  checkOptions(value, keys, context);
  for (const key of keys) {
    const rule = shape[key], input = value[key];
    if (input === undefined && rule.endsWith("?")) continue;
    if (input == null) throw Error(context + " — Missing " + key + ", received " + describeInput(input));
    if (rule.startsWith("dictionary")) checkDictionary(input, context + " " + key);
    if (rule.startsWith("boolean") && typeof input !== "boolean") throw Error(context + " — Expected a boolean for " + key + ", received " + describeInput(input));
    if (rule.startsWith("string") && typeof input !== "string") throw Error(context + " — Expected text for " + key + ", received " + describeInput(input));
    if (rule.startsWith("function") && typeof input !== "function") throw Error(context + " — Expected a function for " + key + ", received " + describeInput(input));
    if (rule.startsWith("array") && !Array.isArray(input)) throw Error(context + " — Expected an array for " + key + ", received " + describeInput(input));
  }
}

export function withRuleContext<T>(label: string, build: () => T): T {
  try {
    return build();
  } catch (error) {
    // Only add context to validation errors. Keep the type and stack of
    // unexpected failures and specialised compiler diagnostics intact.
    if (!(error instanceof Error) || error.constructor !== Error || error.message.startsWith(label)) throw error;
    throw new Error(label + " — " + error.message, { cause: error });
  }
}
