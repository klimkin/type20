export function integerInRange(value: unknown, minimum: number, maximum = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && minimum <= value && value <= maximum;
}

export function requireValid(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

export function id(value: string) {
  requireValid(typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value), `Invalid Hero Lab ID: ${value}`);
}

export function literal(value: string) {
  requireValid(/^[ -~]+$/.test(value) && !/["\\]|\]\]>/.test(value), `Unsafe script literal: ${value}`);
  return value;
}

export function validateIdentity(definition: { id: string; source: { name: string } }) {
  id(definition.id);
  literal(definition.source.name);
}

export function ruleLabel(id: string, name?: string) {
  return name?.trim() && name !== id ? `${name} (${id})` : id;
}

// Also check variables and spreads, which bypass excess-property checks.
export function checkOptions(value: object, allowed: readonly string[], context: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error(context + " — Expected an options object");
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw Error(context + " — Unknown option: " + key);
  }
}

export function checkFlags<T extends object>(options: T, ...names: (keyof T & string)[]) {
  for (const key of names)
    if (options[key] !== undefined && typeof options[key] !== "boolean")
      throw Error("Expected a boolean for " + key);
}

export function withRuleContext<T>(label: string, build: () => T): T {
  try {
    return build();
  } catch (error) {
    if (!(error instanceof Error) || error.message.startsWith(label)) throw error;
    throw new Error(label + " — " + error.message, { cause: error });
  }
}
