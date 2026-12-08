import nextEnv from "@next/env";
import { authorizeAdministrativeDatabase } from "./lib/database-environment.mjs";

const silentLogger = {
  error() {},
  info() {},
  warn() {},
};

nextEnv.loadEnvConfig(process.cwd(), true, silentLogger);
const { databaseUrl } = authorizeAdministrativeDatabase();
const { neon } = await import("@neondatabase/serverless");

const tableNames = [
  "app_users",
  "conversations",
  "messages",
  "conversation_attachments",
  "subscriptions",
  "subscription_history",
  "payment_records",
  "payment_provider_events",
  "usage_balances",
  "usage_events",
  "usage_notifications",
  "user_notifications",
  "wimi_generations",
  "user_memory_settings",
  "user_memories",
];
const sql = neon(databaseUrl);

try {
  const [identity, tables, columns, constraints, indexes] = await sql.transaction(
    (transaction) => [
      transaction`
        SELECT
          current_database() AS database_name,
          version() AS server_version,
          current_setting('transaction_read_only') AS transaction_read_only
      `,
      transaction`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
          AND table_name = ANY(${tableNames})
        ORDER BY table_name
      `,
      transaction`
        SELECT table_name, column_name, data_type, udt_name, is_nullable,
               column_default, character_maximum_length, numeric_precision,
               numeric_scale, datetime_precision, ordinal_position
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = ANY(${tableNames})
        ORDER BY table_name, ordinal_position
      `,
      transaction`
        SELECT
          relation.relname AS table_name,
          constraint_data.conname AS constraint_name,
          CASE constraint_data.contype
            WHEN 'p' THEN 'PRIMARY KEY'
            WHEN 'f' THEN 'FOREIGN KEY'
            WHEN 'u' THEN 'UNIQUE'
            WHEN 'c' THEN 'CHECK'
            WHEN 'n' THEN 'NOT NULL'
            ELSE constraint_data.contype::text
          END AS constraint_type,
          pg_get_constraintdef(constraint_data.oid, true) AS definition
        FROM pg_catalog.pg_constraint AS constraint_data
        JOIN pg_catalog.pg_class AS relation
          ON relation.oid = constraint_data.conrelid
        JOIN pg_catalog.pg_namespace AS namespace
          ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname = 'public'
          AND relation.relname = ANY(${tableNames})
        ORDER BY relation.relname, constraint_type, constraint_data.conname
      `,
      transaction`
        SELECT tablename AS table_name, indexname AS index_name, indexdef AS definition
        FROM pg_catalog.pg_indexes
        WHERE schemaname = 'public'
          AND tablename = ANY(${tableNames})
        ORDER BY tablename, indexname
      `,
    ],
    {
      readOnly: true,
      isolationLevel: "RepeatableRead",
      fetchOptions: { signal: AbortSignal.timeout(15000) },
    },
  );

  if (identity[0]?.transaction_read_only !== "on") {
    throw new Error("READ_ONLY_TRANSACTION_NOT_CONFIRMED");
  }

  console.log(JSON.stringify({
    authorizedTarget: {
      environment: process.env.DATABASE_ENVIRONMENT,
      projectId: process.env.NEON_PROJECT_ID,
      branchId: process.env.NEON_BRANCH_ID,
      endpointId: process.env.NEON_ENDPOINT_ID,
    },
    identity: identity[0],
    expectedTableCount: tableNames.length,
    tables,
    columns,
    constraints,
    indexes,
  }, null, 2));
} catch {
  console.error("Read-only database inspection failed; no diagnostic details or connection values were emitted.");
  process.exitCode = 1;
}
