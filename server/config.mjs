import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

try {
  process.loadEnvFile?.(resolve(projectRoot, ".env"));
} catch (err) {
  if (err?.code !== "ENOENT") throw err;
}

function resolveDbPath(filePath) {
  if (filePath === "~") return homedir();
  if (filePath.startsWith("~/")) return resolve(homedir(), filePath.slice(2));
  return resolve(projectRoot, filePath);
}

const defaultDbPath = resolve(projectRoot, "data/nutrition.sqlite");

export const dbPath = process.env.LOGICAL_DB
  ? resolveDbPath(process.env.LOGICAL_DB)
  : defaultDbPath;
