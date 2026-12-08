import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import type { ProcessedUpload } from "./types";

const MAX_STORED_BINARY_BYTES = 20 * 1024 * 1024;

export type AttachmentOwner = {
  userId: string;
  conversationId?: string | null;
  messageId?: string | null;
  sourceType: "chat" | "wimi";
};

export async function persistAttachment(
  owner: AttachmentOwner,
  upload: ProcessedUpload,
  filename = upload.filename,
) {
  if (upload.bytes.length === 0 || upload.bytes.length > MAX_STORED_BINARY_BYTES) {
    throw new Error("STORED_FILE_SIZE_LIMIT");
  }
  const db = getDb();
  const rows = await db`
    WITH stored_attachment AS (
      INSERT INTO conversation_attachments (
        user_id, conversation_id, message_id, filename, content_type,
        byte_size, extracted_text, sha256, processing_status,
        processing_metadata, source_type, expires_at
      )
      VALUES (
        ${owner.userId},
        ${owner.conversationId ?? null},
        ${owner.messageId ?? null},
        ${filename},
        ${upload.contentType},
        ${upload.byteSize},
        ${upload.extractedText},
        ${upload.sha256},
        ${upload.processingStatus},
        ${JSON.stringify(upload.processingMetadata)}::jsonb,
        ${owner.sourceType},
        CASE WHEN ${owner.sourceType} = 'wimi' THEN NOW() + INTERVAL '1 day' ELSE NULL END
      )
      RETURNING id
    )
    INSERT INTO conversation_attachment_blobs (attachment_id, data)
    SELECT stored_attachment.id, ${upload.bytes}::bytea
    FROM stored_attachment
    RETURNING attachment_id
  `;
  const attachmentId = rows[0]?.attachment_id;
  if (typeof attachmentId !== "string") throw new Error("ATTACHMENT_STORAGE_FAILED");
  return attachmentId;
}

export function decodeStoredBinary(value: unknown) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === "string") {
    const hex = value.startsWith("\\x") ? value.slice(2) : value;
    if (/^(?:[0-9a-f]{2})*$/i.test(hex)) return Buffer.from(hex, "hex");
  }
  throw new Error("ATTACHMENT_BINARY_INVALID");
}

export async function readOwnedAttachment(userId: string, attachmentId: string) {
  const db = getDb();
  const rows = await db`
    SELECT a.id, a.filename, a.content_type, a.byte_size, a.sha256,
           a.processing_status, a.processing_metadata, a.source_type, b.data
    FROM conversation_attachments a
    JOIN conversation_attachment_blobs b ON b.attachment_id = a.id
    LEFT JOIN conversations c ON c.id = a.conversation_id
    WHERE a.id = ${attachmentId}
      AND (a.user_id = ${userId} OR c.user_id = ${userId})
    LIMIT 1
  `;
  if (!rows[0]) return null;
  const data = decodeStoredBinary(rows[0].data);
  if (
    data.length !== Number(rows[0].byte_size) ||
    typeof rows[0].sha256 !== "string" ||
    !/^[0-9a-f]{64}$/i.test(rows[0].sha256)
  ) {
    throw new Error("ATTACHMENT_INTEGRITY_FAILED");
  }
  const digest = createHash("sha256").update(data).digest("hex");
  if (digest !== rows[0].sha256.toLowerCase()) {
    throw new Error("ATTACHMENT_INTEGRITY_FAILED");
  }
  return {
    id: String(rows[0].id),
    filename: String(rows[0].filename),
    contentType: String(rows[0].content_type),
    byteSize: data.length,
    sourceType: rows[0].source_type === "wimi" ? "wimi" as const : "chat" as const,
    data,
  };
}

export async function readOwnedMessageAttachments(
  userId: string,
  conversationId: string,
  messageId: string,
) {
  const db = getDb();
  const rows = await db`
    SELECT a.id
    FROM conversation_attachments a
    JOIN conversations c ON c.id = a.conversation_id
    JOIN messages m ON m.id = a.message_id AND m.conversation_id = c.id
    JOIN conversation_attachment_blobs b ON b.attachment_id = a.id
    WHERE c.user_id = ${userId}
      AND c.id = ${conversationId}
      AND m.id = ${messageId}
      AND m.role = 'user'
    ORDER BY a.created_at ASC
    LIMIT 5
  `;
  const attachments = [];
  for (const row of rows) {
    if (typeof row.id !== "string") continue;
    const attachment = await readOwnedAttachment(userId, row.id);
    if (attachment?.sourceType === "chat") attachments.push(attachment);
  }
  return attachments;
}

export async function deleteOwnedAttachment(userId: string, attachmentId: string) {
  const db = getDb();
  const rows = await db`
    DELETE FROM conversation_attachments
    WHERE id = ${attachmentId} AND user_id = ${userId}
    RETURNING id
  `;
  return Boolean(rows[0]);
}
