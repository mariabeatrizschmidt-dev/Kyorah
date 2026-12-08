
import { NextResponse } from "next/server";

import { getAdminSession } from "@/lib/admin";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const MAX_RESULTS = 20;

export async function GET(request: Request) {
  try {
    const session = await getAdminSession();

    if (!session) {
      return NextResponse.json(
        { error: "Acesso não autorizado." },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim() ?? "";

    if (query.length < 2) {
      return NextResponse.json(
        { users: [], message: "Informe pelo menos 2 caracteres." },
        { status: 200 },
      );
    }

    if (query.length > 100) {
      return NextResponse.json(
        { error: "A pesquisa excede o limite permitido." },
        { status: 400 },
      );
    }

    const db = getDb();
    const search = `%${query}%`;

    const users = await db`
      SELECT
        id,
        email,
        display_name AS "displayName",
        image_url AS "imageUrl"
      FROM app_users
      WHERE
        display_name ILIKE ${search}
        OR email ILIKE ${search}
      ORDER BY display_name ASC NULLS LAST
      LIMIT ${MAX_RESULTS}
    `;

    return NextResponse.json(
      { users },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("Admin user search failed:", {
      message: error instanceof Error ? error.message : "UNKNOWN_ERROR",
    });

    return NextResponse.json(
      { error: "Não foi possível pesquisar usuários." },
      { status: 500 },
    );
  }
}
