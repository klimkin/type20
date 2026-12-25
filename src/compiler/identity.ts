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

export function withRuleContext<T>(label: string, build: () => T): T {
  try {
    return build();
  } catch (error) {
    if (!(error instanceof Error) || error.message.startsWith(label)) throw error;
    throw new Error(label + " — " + error.message, { cause: error });
  }
}
