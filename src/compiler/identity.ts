export function requireValid(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

export function id(value: string) {
  requireValid(/^[a-zA-Z][a-zA-Z0-9_]{0,9}$/.test(value), `Invalid Hero Lab ID: ${value}`);
}

export function literal(value: string) {
  requireValid(/^[ -~]+$/.test(value) && !/["\\]|\]\]>/.test(value), `Unsafe script literal: ${value}`);
  return value;
}

export function validateIdentity(definition: { id: string; source: { name: string } }) {
  id(definition.id);
  literal(definition.source.name);
}
