import { randomUUID } from "node:crypto";
import { authorizeAdministrativeDatabase } from "./lib/database-environment.mjs";

const { databaseUrl } = authorizeAdministrativeDatabase();
const { neon } = await import("@neondatabase/serverless");

const sql = neon(databaseUrl);
const runId = randomUUID();
const subjectA = `isolation-test:${runId}:a`;
const subjectB = `isolation-test:${runId}:b`;
let userA;
let conversationB;
let attachmentB;

try {
  const createdA = await sql`
    INSERT INTO app_users (auth_subject, email, display_name)
    VALUES (${subjectA}, ${`${runId}-a@example.invalid`}, 'Isolation test A')
    RETURNING id
  `;
  userA = createdA[0].id;
  const createdB = await sql`
    INSERT INTO app_users (auth_subject, email, display_name)
    VALUES (${subjectB}, ${`${runId}-b@example.invalid`}, 'Isolation test B')
    RETURNING id
  `;
  const userB = createdB[0].id;
  const [persistedUserA] = await sql`
    SELECT id FROM app_users WHERE auth_subject = ${subjectA}
  `;
  const attachmentJson = JSON.stringify([{
    filename: "fixture.txt",
    content_type: "text/plain",
    byte_size: 12,
    extracted_text: "Fixture text",
  }]);
  const [conversationA] = await sql`
    WITH new_conversation AS (
      INSERT INTO conversations (user_id, title, model_id)
      VALUES (${userA}, 'Isolation test A', 'isolation-test')
      RETURNING id
    ),
    user_message AS (
      INSERT INTO messages (conversation_id, role, content)
      SELECT id, 'user', 'Private message A' FROM new_conversation
      RETURNING conversation_id
    ),
    saved_attachments AS (
      INSERT INTO conversation_attachments (conversation_id, filename, content_type, byte_size, extracted_text)
      SELECT user_message.conversation_id, uploaded.filename, uploaded.content_type,
             uploaded.byte_size, uploaded.extracted_text
      FROM user_message
      CROSS JOIN jsonb_to_recordset(${attachmentJson}::jsonb)
        AS uploaded(filename text, content_type text, byte_size integer, extracted_text text)
      RETURNING id
    )
    SELECT user_message.conversation_id,
           (SELECT COUNT(*) FROM saved_attachments) AS attachments_saved
    FROM user_message
  `;
  const providerUsage = JSON.stringify({ inputTokens: 7, outputTokens: 3, totalTokens: 10 });
  const [assistantMessage] = await sql`
    INSERT INTO messages (
      conversation_id, role, content, model_id, provider_model, provider_usage
    )
    VALUES (
      ${conversationA.conversation_id}, 'assistant', 'Persisted assistant response',
      'hakar-exodum', 'provider-hakar', ${providerUsage}::jsonb
    )
    RETURNING model_id, provider_model, provider_usage
  `;
  await sql`
    UPDATE conversations SET updated_at = NOW()
    WHERE id = ${conversationA.conversation_id}
  `;
  const [continuedConversationA] = await sql`
    WITH updated_conversation AS (
      UPDATE conversations
      SET model_id = 'isolation-test', updated_at = NOW()
      WHERE id = ${conversationA.conversation_id} AND user_id = ${userA}
      RETURNING id
    ),
    user_message AS (
      INSERT INTO messages (conversation_id, role, content)
      SELECT id, 'user', 'Follow-up message A' FROM updated_conversation
      RETURNING conversation_id
    ),
    saved_attachments AS (
      INSERT INTO conversation_attachments (conversation_id, filename, content_type, byte_size, extracted_text)
      SELECT user_message.conversation_id, uploaded.filename, uploaded.content_type,
             uploaded.byte_size, uploaded.extracted_text
      FROM user_message
      CROSS JOIN jsonb_to_recordset('[]'::jsonb)
        AS uploaded(filename text, content_type text, byte_size integer, extracted_text text)
      RETURNING id
    )
    SELECT user_message.conversation_id,
           (SELECT COUNT(*) FROM saved_attachments) AS attachments_saved
    FROM user_message
  `;
  const historyA = await sql`
    SELECT role, content, created_at
    FROM messages
    WHERE conversation_id = ${conversationA.conversation_id}
    ORDER BY created_at ASC
  `;
  const [renamedConversationA] = await sql`
    UPDATE conversations
    SET title = 'Updated isolation test A', updated_at = NOW()
    WHERE id = ${conversationA.conversation_id} AND user_id = ${userA}
    RETURNING id, title
  `;
  const [createdConversationB] = await sql`
    INSERT INTO conversations (user_id, title, model_id)
    VALUES (${userB}, 'Isolation test B', 'isolation-test')
    RETURNING id
  `;
  conversationB = createdConversationB.id;
  await sql`
    INSERT INTO messages (conversation_id, role, content)
    VALUES (${conversationB}, 'user', 'Private message B')
  `;
  const [createdAttachmentB] = await sql`
    INSERT INTO conversation_attachments (conversation_id, filename, content_type, byte_size, extracted_text)
    VALUES (${conversationB}, 'private-b.txt', 'text/plain', 14, 'Private file B')
    RETURNING id
  `;
  attachmentB = createdAttachmentB.id;
  const [ownedAttachment] = await sql`
    SELECT filename
    FROM conversation_attachments
    WHERE conversation_id = ${conversationA.conversation_id}
  `;

  const [foreignConversation] = await sql`
    SELECT id FROM conversations
    WHERE id = ${conversationB} AND user_id = ${userA}
    LIMIT 1
  `;
  const [visibleConversations] = await sql`
    SELECT COUNT(*)::int AS count
    FROM conversations
    WHERE user_id = ${userA}
  `;
  const [foreignMessages] = await sql`
    SELECT m.id
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE c.id = ${conversationB} AND c.user_id = ${userA}
  `;
  const [foreignAttachments] = await sql`
    SELECT a.id
    FROM conversation_attachments a
    JOIN conversations c ON c.id = a.conversation_id
    WHERE c.id = ${conversationB} AND c.user_id = ${userA}
  `;
  const [foreignRename] = await sql`
    UPDATE conversations SET title = 'Unauthorized rename'
    WHERE id = ${conversationB} AND user_id = ${userA}
    RETURNING id
  `;
  const [foreignDelete] = await sql`
    DELETE FROM conversations
    WHERE id = ${conversationB} AND user_id = ${userA}
    RETURNING id
  `;
  const [foreignAttachmentDelete] = await sql`
    DELETE FROM conversation_attachments a
    USING conversations c
    WHERE a.id = ${attachmentB}
      AND c.id = a.conversation_id
      AND c.user_id = ${userA}
    RETURNING a.id
  `;
  const [ownerStillHasConversation] = await sql`
    SELECT id FROM conversations
    WHERE id = ${conversationB} AND user_id = ${userB}
  `;
  const [ownerStillHasAttachment] = await sql`
    SELECT a.id
    FROM conversation_attachments a
    JOIN conversations c ON c.id = a.conversation_id
    WHERE a.id = ${attachmentB} AND c.user_id = ${userB}
  `;
  const [deletedConversationA] = await sql`
    DELETE FROM conversations
    WHERE id = ${conversationA.conversation_id} AND user_id = ${userA}
    RETURNING id
  `;
  const remainingConversationAMessages = await sql`
    SELECT id FROM messages WHERE conversation_id = ${conversationA.conversation_id}
  `;
  const remainingConversationAAttachments = await sql`
    SELECT id FROM conversation_attachments
    WHERE conversation_id = ${conversationA.conversation_id}
  `;

  if (
    foreignConversation ||
    foreignMessages ||
    foreignAttachments ||
    foreignRename ||
    foreignDelete ||
    foreignAttachmentDelete ||
    !ownerStillHasConversation ||
    !ownerStillHasAttachment ||
    persistedUserA?.id !== userA ||
    renamedConversationA?.id !== conversationA.conversation_id ||
    renamedConversationA?.title !== "Updated isolation test A" ||
    historyA.length !== 3 ||
    !historyA.some((message) => message.role === "user" && message.content === "Private message A") ||
    !historyA.some((message) => message.role === "assistant" && message.content === "Persisted assistant response") ||
    !historyA.some((message) => message.content === "Follow-up message A") ||
    !historyA.every((message, index) =>
      index === 0 || new Date(historyA[index - 1].created_at) <= new Date(message.created_at)
    ) ||
    deletedConversationA?.id !== conversationA.conversation_id ||
    remainingConversationAMessages.length !== 0 ||
    remainingConversationAAttachments.length !== 0 ||
    !ownedAttachment ||
    assistantMessage.model_id !== "hakar-exodum" ||
    assistantMessage.provider_model !== "provider-hakar" ||
    assistantMessage.provider_usage.totalTokens !== 10 ||
    Number(conversationA.attachments_saved) !== 1 ||
    Number(continuedConversationA.attachments_saved) !== 0 ||
    visibleConversations.count !== 1 ||
    !conversationA ||
    continuedConversationA.conversation_id !== conversationA.conversation_id
  ) {
    throw new Error("Dados de outro usuário ficaram visíveis.");
  }
  console.log("PASS: conversas, mensagens e anexos respeitam o isolamento por proprietário.");
} catch {
  console.error("FAIL: teste de isolamento não concluído; confirme a configuração do Neon e a aplicação de database/schema.sql.");
  process.exitCode = 1;
} finally {
  try {
    await sql`
      DELETE FROM app_users
      WHERE auth_subject IN (${subjectA}, ${subjectB})
    `;
    const [remaining] = await sql`
      SELECT COUNT(*)::int AS count
      FROM app_users
      WHERE auth_subject IN (${subjectA}, ${subjectB})
    `;
    if (remaining.count !== 0) throw new Error("TEST_FIXTURE_CLEANUP_FAILED");
  } catch {
    console.error("FAIL: não foi possível confirmar a limpeza dos registros temporários do teste.", {
      testRunId: runId,
    });
    process.exitCode = 1;
  }
}
