import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { authorizeAdministrativeDatabase } from "./lib/database-environment.mjs";

const authorizedTargets = JSON.parse(
  await readFile(new URL("../database/authorized-targets.json", import.meta.url), "utf8"),
);

const pinnedDevelopmentTarget = {
  development: {
    projectId: "test-project-id",
    branchId: "test-branch-id",
    endpointId: "ep-test-endpoint",
  },
};

const validEnvironment = {
  NODE_ENV: "development",
  DATABASE_ENVIRONMENT: "development",
  DATABASE_URL: "postgresql://test-user:sentinel-password@ep-test-endpoint.us-east-1.aws.neon.tech/testdb",
  NEON_PROJECT_ID: "test-project-id",
  NEON_BRANCH_ID: "test-branch-id",
  NEON_ENDPOINT_ID: "ep-test-endpoint",
};

function assertBlocked(env, trustedTargets = pinnedDevelopmentTarget) {
  assert.throws(
    () => authorizeAdministrativeDatabase({ env, trustedTargets }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.doesNotMatch(error.message, /sentinel-password|test-user|ep-test-endpoint|testdb/);
      return true;
    },
  );
}

test("blocks a missing environment identity", () => {
  const env = { ...validEnvironment };
  delete env.DATABASE_ENVIRONMENT;
  assertBlocked(env);
});

test("blocks incomplete Neon identity", () => {
  const env = { ...validEnvironment };
  delete env.NEON_BRANCH_ID;
  assertBlocked(env);
});

test("blocks conflicting runtime and database environments", () => {
  assertBlocked({ ...validEnvironment, NODE_ENV: "test" });
});

test("explicitly blocks production", () => {
  assertBlocked({
    ...validEnvironment,
    NODE_ENV: "production",
    DATABASE_ENVIRONMENT: "production",
  });
  assertBlocked({ ...validEnvironment, NODE_ENV: "production" });
});

test("recognizes but does not authorize the test environment for administrative scripts", () => {
  assertBlocked({
    ...validEnvironment,
    NODE_ENV: "test",
    DATABASE_ENVIRONMENT: "test",
  });
});

test("blocks development when the target identity is not pinned", () => {
  assertBlocked(validEnvironment, { development: null });
});

test("blocks confirmed project and branch IDs while endpoint ID is absent", () => {
  const partialTarget = {
    development: {
      projectId: "aged-dream-80226164",
      branchId: "br-withered-dust-b6cqseru",
      endpointId: null,
    },
  };
  const env = {
    ...validEnvironment,
    NEON_PROJECT_ID: "aged-dream-80226164",
    NEON_BRANCH_ID: "br-withered-dust-b6cqseru",
    NEON_ENDPOINT_ID: undefined,
  };
  assertBlocked(env, partialTarget);
});

test("blocks a divergent project ID", () => {
  assertBlocked({
    ...validEnvironment,
    NEON_PROJECT_ID: "different-project-id",
  });
});

test("blocks a divergent branch ID", () => {
  assertBlocked({
    ...validEnvironment,
    NEON_BRANCH_ID: "different-branch-id",
  });
});

test("blocks an incomplete allowlist", () => {
  assertBlocked(validEnvironment, {
    development: {
      projectId: "test-project-id",
      branchId: "test-branch-id",
    },
  });
});

test("the checked-in target contains the confirmed development identifiers", () => {
  assert.deepEqual(authorizedTargets.development, {
    projectId: "aged-dream-80226164",
    branchId: "br-withered-dust-b6cqseru",
    endpointId: "ep-wild-band-b6xbs4yd",
  });
});

test("the checked-in target blocks when the endpoint ID is absent from runtime configuration", () => {
  const target = authorizedTargets.development;
  assert.throws(
    () => authorizeAdministrativeDatabase({
      env: {
        ...validEnvironment,
        NEON_PROJECT_ID: target.projectId,
        NEON_BRANCH_ID: target.branchId,
        NEON_ENDPOINT_ID: undefined,
      },
      trustedTargets: authorizedTargets,
    }),
    /does not match the pinned development target/,
  );
});

test("blocks development when URL endpoint differs from the pinned identity", () => {
  assertBlocked({
    ...validEnvironment,
    DATABASE_URL: "postgresql://test-user:sentinel-password@ep-other-endpoint.us-east-1.aws.neon.tech/testdb",
  });
});

test("blocks a divergent endpoint ID", () => {
  assertBlocked({
    ...validEnvironment,
    NEON_ENDPOINT_ID: "ep-other-endpoint",
  });
});

test("blocks invalid database URLs without echoing their contents", () => {
  assertBlocked({ ...validEnvironment, DATABASE_URL: "not-a-url-sentinel-password" });
});

test("blocks hostnames outside Neon", () => {
  assertBlocked({
    ...validEnvironment,
    DATABASE_URL: "postgresql://test-user:sentinel-password@ep-test-endpoint.attacker.invalid/testdb",
  });
});

test("blocks a simulated production endpoint", () => {
  assertBlocked({
    ...validEnvironment,
    DATABASE_URL: "postgresql://test-user:sentinel-password@ep-production-endpoint.us-east-1.aws.neon.tech/testdb",
    NEON_ENDPOINT_ID: "ep-production-endpoint",
  });
});

test("accepts a simulated URL matching the checked-in development target without connecting", () => {
  const target = authorizedTargets.development;
  const env = {
    NODE_ENV: "development",
    DATABASE_ENVIRONMENT: "development",
    DATABASE_URL: `postgresql://test-user:sentinel-password@${target.endpointId}.us-east-1.aws.neon.tech/testdb`,
    NEON_PROJECT_ID: target.projectId,
    NEON_BRANCH_ID: target.branchId,
    NEON_ENDPOINT_ID: target.endpointId,
  };
  const authorized = authorizeAdministrativeDatabase({
    env,
    trustedTargets: authorizedTargets,
  });
  assert.equal(authorized.databaseUrl, env.DATABASE_URL);
});

test("administrative scripts authorize before loading the Neon client", async () => {
  for (const filename of ["apply-db-schema.mjs", "test-db-isolation.mjs", "inspect-db-readonly.mjs"]) {
    const source = await readFile(new URL(`./${filename}`, import.meta.url), "utf8");
    const guardCall = source.indexOf("authorizeAdministrativeDatabase()");
    const neonImport = source.indexOf('await import("@neondatabase/serverless")');

    assert.ok(guardCall >= 0, `${filename} must call the shared guard`);
    assert.ok(neonImport > guardCall, `${filename} must authorize before loading Neon`);
    if (filename !== "inspect-db-readonly.mjs") {
      assert.doesNotMatch(source, /loadEnvConfig|nextEnv/);
    }
  }
});

test("read-only inspector only queries identity and catalog metadata", async () => {
  const source = await readFile(new URL("./inspect-db-readonly.mjs", import.meta.url), "utf8");
  assert.match(source, /readOnly:\s*true/);
  assert.match(source, /AbortSignal\.timeout\(15000\)/);
  assert.match(source, /transaction_read_only/);
  assert.match(source, /information_schema\.tables/);
  assert.match(source, /information_schema\.columns/);
  assert.match(source, /pg_catalog\.pg_constraint/);
  assert.match(source, /pg_catalog\.pg_indexes/);
  assert.match(source, /WHEN 'n' THEN 'NOT NULL'/);
  assert.doesNotMatch(source, /\b(?:INSERT|UPDATE|DELETE|UPSERT|CREATE|ALTER|DROP|TRUNCATE)\b/i);
  assert.doesNotMatch(source, /SELECT\s+\*\s+FROM|FROM\s+(?:app_users|conversations|messages|conversation_attachments)\b/i);
  assert.doesNotMatch(source, /console\.(?:log|error)\([^)]*(?:databaseUrl|DATABASE_URL|hostname|password)/i);
});

test("read-only inspector handles failures without leaking diagnostics and uses stateless HTTP", async () => {
  const source = await readFile(new URL("./inspect-db-readonly.mjs", import.meta.url), "utf8");
  assert.match(source, /catch\s*\{\s*console\.error\("Read-only database inspection failed/);
  assert.match(source, /process\.exitCode\s*=\s*1/);
  assert.doesNotMatch(source, /error\.message|error\.stack|databaseUrl.*console/);
  assert.doesNotMatch(source, /new\s+(?:Pool|Client)|\.connect\(|\.end\(/);
  assert.match(source, /AbortSignal\.timeout\(15000\)/);
});

test("schema statements and catalog validation are submitted in one Neon transaction", async () => {
  const source = await readFile(new URL("./apply-db-schema.mjs", import.meta.url), "utf8");
  assert.match(source, /sql\.transaction\(\(transaction\)\s*=>\s*\[/);
  assert.match(source, /\.\.\.statements\.map\(\(statement\)\s*=>\s*transaction\(statement,\s*\[\]\)\)/);
});
