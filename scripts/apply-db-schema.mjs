import { readFile } from "node:fs/promises";
import { authorizeAdministrativeDatabase } from "./lib/database-environment.mjs";

const { databaseUrl } = authorizeAdministrativeDatabase();
const { neon } = await import("@neondatabase/serverless");

const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const statements = schema
  .split(/;\s*(?:\r?\n|$)/)
  .map((statement) => statement.replace(/^\s*--.*$/gm, "").trim())
  .filter(Boolean);

if (statements.length === 0) {
  console.error("database/schema.sql não contém instruções executáveis.");
  process.exit(1);
}

const sql = neon(databaseUrl);
try {
  const results = await sql.transaction((transaction) => [
    ...statements.map((statement) => transaction(statement, [])),
    transaction`
    SELECT
      to_regclass('public.app_users') AS app_users,
      to_regclass('public.conversations') AS conversations,
      to_regclass('public.messages') AS messages,
      to_regclass('public.conversation_attachment_blobs') AS conversation_attachment_blobs,
      to_regclass('public.wimi_generations') AS wimi_generations,
      to_regclass('public.subscription_history') AS subscription_history,
      to_regclass('public.payment_records') AS payment_records,
      to_regclass('public.payment_provider_events') AS payment_provider_events,
      to_regclass('public.usage_balances') AS usage_balances,
      to_regclass('public.usage_events') AS usage_events,
      to_regclass('public.user_notifications') AS user_notifications
    `,
  ]);
  const verificationRows = results[results.length - 1];
  const [tables] = verificationRows;
  if (
    !tables?.app_users ||
    !tables?.conversations ||
    !tables?.messages ||
    !tables?.conversation_attachment_blobs ||
    !tables?.wimi_generations ||
    !tables?.subscription_history ||
    !tables?.payment_records ||
    !tables?.payment_provider_events ||
    !tables?.usage_balances ||
    !tables?.usage_events ||
    !tables?.user_notifications
  ) {
    throw new Error("SCHEMA_VALIDATION_FAILED");
  }
  console.log(`Schema aplicado e validado: ${statements.length} instruções; tabelas principais disponíveis.`);
} catch {
  console.error("Falha ao aplicar ou validar database/schema.sql; verifique o estado antes de tentar novamente.");
  process.exitCode = 1;
}
