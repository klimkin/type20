import { afterAll } from "bun:test";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function verificationWorkspace() {
  const dir = mkdtempSync(join(tmpdir(), "type20-verify-"));
  afterAll(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
