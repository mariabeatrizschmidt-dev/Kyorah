import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { isSameOrigin } from "@/lib/request-origin";

const updateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("read"),
    notificationId: z.string().uuid(),
  }).strict(),
  z.object({
    action: z.literal("read-all"),
  }).strict(),
]);

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const db = getDb();
    const rows = await db`
      WITH recent AS (
        SELECT id, category, title, body, created_at, read_at
        FROM user_notifications
        WHERE user_id = ${session.user.id}
        ORDER BY created_at DESC, id DESC
        LIMIT 50
      )
      SELECT recent.id, recent.category, recent.title, recent.body,
             recent.created_at AS "createdAt", recent.read_at AS "readAt",
             (SELECT COUNT(*)::INTEGER
              FROM user_notifications
              WHERE user_id = ${session.user.id} AND read_at IS NULL) AS "unreadCount"
      FROM recent
      ORDER BY recent.created_at DESC, recent.id DESC
    `;
    return NextResponse.json({
      notifications: rows.map((row) => ({
        ...row,
        unread: row.readAt === null,
      })),
      unreadCount: Number(rows[0]?.unreadCount ?? 0),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Kyorah notifications query failed", {
      error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
    });
    return NextResponse.json({ error: "Não foi possível carregar as notificações." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Origem da solicitação inválida." }, { status: 403 });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Ação de notificação inválida." }, { status: 400 });
  }

  try {
    const db = getDb();
    if (parsed.data.action === "read-all") {
      const updated = await db`
        UPDATE user_notifications
        SET read_at = NOW()
        WHERE user_id = ${session.user.id} AND read_at IS NULL
        RETURNING id
      `;
      return NextResponse.json({ updated: updated.length });
    }

    const updated = await db`
      UPDATE user_notifications
      SET read_at = COALESCE(read_at, NOW())
      WHERE user_id = ${session.user.id} AND id = ${parsed.data.notificationId}
      RETURNING id
    `;
    if (!updated[0]) {
      return NextResponse.json({ error: "Notificação não encontrada." }, { status: 404 });
    }
    return NextResponse.json({ updated: 1 });
  } catch (error) {
    console.error("Kyorah notification update failed", {
      error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
    });
    return NextResponse.json({ error: "Não foi possível atualizar as notificações." }, { status: 503 });
  }
}
