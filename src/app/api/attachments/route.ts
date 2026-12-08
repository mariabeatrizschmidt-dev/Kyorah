import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const db = getDb();
    await db`
      WITH expired_orphans AS (
        SELECT a.id
        FROM conversation_attachments a
        WHERE a.user_id = ${session.user.id}
          AND a.source_type = 'wimi'
          AND a.expires_at <= NOW()
          AND NOT EXISTS (
            SELECT 1 FROM wimi_generations g
            WHERE g.attachment_id = a.id AND g.user_id = a.user_id
          )
        ORDER BY a.expires_at
        LIMIT 20
      )
      DELETE FROM conversation_attachments a
      USING expired_orphans e
      WHERE a.id = e.id
    `;
    const attachments = await db`
      SELECT a.id, a.filename, a.content_type, a.byte_size, a.created_at,
             a.source_type, c.id AS conversation_id, c.title AS conversation_title
      FROM conversation_attachments a
      JOIN conversation_attachment_blobs b ON b.attachment_id = a.id
      LEFT JOIN conversations c ON c.id = a.conversation_id
      WHERE a.user_id = ${session.user.id} OR c.user_id = ${session.user.id}
      ORDER BY a.created_at DESC
      LIMIT 100
    `;
    return NextResponse.json({ attachments });
  } catch {
    console.error("Kyorah attachment library query failed");
    return NextResponse.json({ error: "Não foi possível carregar a biblioteca." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  const attachmentId = z.string().uuid().safeParse(new URL(request.url).searchParams.get("attachmentId"));
  if (!attachmentId.success) {
    return NextResponse.json({ error: "Identificador de arquivo inválido." }, { status: 400 });
  }

  try {
    const db = getDb();
    const [owned] = await db`
      SELECT a.id, a.source_type, g.request_id
      FROM conversation_attachments a
      LEFT JOIN wimi_generations g ON g.attachment_id = a.id AND g.user_id = ${session.user.id}
      LEFT JOIN conversations c ON c.id = a.conversation_id
      WHERE a.id = ${attachmentId.data}
        AND (a.user_id = ${session.user.id} OR c.user_id = ${session.user.id})
      LIMIT 1
    `;
    if (!owned) {
      return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
    }
    const deleted = await db`
      DELETE FROM conversation_attachments a
      WHERE a.id = ${attachmentId.data}
        AND (
          a.user_id = ${session.user.id}
          OR EXISTS (
            SELECT 1 FROM conversations c
            WHERE c.id = a.conversation_id AND c.user_id = ${session.user.id}
          )
        )
      RETURNING a.id
    `;
    if (!deleted[0]) {
      return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
    }
    if (owned.source_type === "wimi" && typeof owned.request_id === "string") {
      await db`
        UPDATE wimi_generations
        SET image_persisted = FALSE, attachment_id = NULL, updated_at = NOW()
        WHERE user_id = ${session.user.id} AND request_id = ${owned.request_id}
      `;
    }
    return NextResponse.json({ deleted: true });
  } catch {
    console.error("Kyorah attachment deletion failed");
    return NextResponse.json({ error: "Não foi possível excluir o arquivo." }, { status: 503 });
  }
}
