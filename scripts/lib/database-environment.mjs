import { readFileSync } from "node:fs";

const targetConfigurationUrl = new URL("../../database/authorized-targets.json", import.meta.url);
const supportedEnvironments = new Set(["development", "test", "production"]);

function readTrustedTargets() {
  try {
    return JSON.parse(readFileSync(targetConfigurationUrl, "utf8"));
  } catch {
    throw new Error("Trusted database target configuration is unavailable or invalid.");
  }
}

function isNonEmptyIdentifier(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value);
}

function isCompleteTarget(target) {
  return target && [
    target.projectId,
    target.branchId,
    target.endpointId,
  ].every(isNonEmptyIdentifier);
}

export function authorizeAdministrativeDatabase({
  env = process.env,
  trustedTargets = readTrustedTargets(),
} = {}) {
  if (env.NODE_ENV === "production" || env.DATABASE_ENVIRONMENT === "production") {
    throw new Error("Administrative database operations are blocked for production.");
  }

  const environment = env.DATABASE_ENVIRONMENT;
  if (!supportedEnvironments.has(environment)) {
    throw new Error("DATABASE_ENVIRONMENT must explicitly identify development, test, or production.");
  }
  if (env.NODE_ENV !== environment) {
    throw new Error("NODE_ENV and DATABASE_ENVIRONMENT must both be set and match.");
  }
  if (environment !== "development") {
    throw new Error("Administrative database operations are authorized only for development.");
  }

  const target = trustedTargets?.development;
  if (!isCompleteTarget(target)) {
    throw new Error("The development database identity has not been pinned in trusted configuration.");
  }

  if (
    env.NEON_PROJECT_ID !== target.projectId ||
    env.NEON_BRANCH_ID !== target.branchId ||
    env.NEON_ENDPOINT_ID !== target.endpointId
  ) {
    throw new Error("Configured Neon project, branch, or endpoint does not match the pinned development target.");
  }

  if (typeof env.DATABASE_URL !== "string" || env.DATABASE_URL.length === 0) {
    throw new Error("DATABASE_URL is required for the authorized development target.");
  }

  let databaseUrl;
  try {
    databaseUrl = new URL(env.DATABASE_URL);
  } catch {
    throw new Error("DATABASE_URL is invalid.");
  }

  if (
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
    !databaseUrl.hostname.endsWith(".neon.tech")
  ) {
    throw new Error("DATABASE_URL must identify a Neon PostgreSQL endpoint.");
  }

  const endpointLabel = databaseUrl.hostname.split(".")[0];
  if (
    endpointLabel !== target.endpointId &&
    endpointLabel !== `${target.endpointId}-pooler`
  ) {
    throw new Error("DATABASE_URL endpoint does not match the pinned development target.");
  }

  return { databaseUrl: env.DATABASE_URL };
}
