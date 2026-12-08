import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

export async function readModelIdentityFile(identityFile) {
  const root = resolve(process.cwd(), "models");
  const path = resolve(process.cwd(), identityFile);
  if (!path.startsWith(`${root}${sep}`)) throw new Error("MODEL_IDENTITY_PATH_INVALID");
  const identity = (await readFile(path, "utf8")).trim();
  if (!identity) throw new Error("MODEL_IDENTITY_EMPTY");
  return identity;
}
