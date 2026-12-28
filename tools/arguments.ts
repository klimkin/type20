import { parseArgs, type ParseArgsConfig } from "node:util";

// Parse before opening inputs or writing artifacts. By default a tool
// takes no arguments. Commands with positional paths opt in explicitly.
export function argumentsFor<const T extends Pick<ParseArgsConfig, "options" | "allowPositionals">>(config: T) {
  return parseArgs({ ...config, strict: true, args: Bun.argv.slice(2) });
}

export function paths(usage?: string) {
  const { positionals } = argumentsFor({ allowPositionals: true });
  if (usage && positionals.length !== 1) throw Error(usage);
  return positionals;
}
