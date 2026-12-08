import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { executeServerTool } from "@/lib/tools/server-registry";
import { ToolExecutionError } from "@/lib/tools/registry.mjs";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  const url = new URL(request.url);
  const query = z.string().trim().min(1).max(300).safeParse(url.searchParams.get("q"));
  if (!query.success) {
    return NextResponse.json({ error: "Consulta inválida." }, { status: 400 });
  }

  if (!session.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();

  try {
    const result = await executeServerTool(
      "web_research",
      { query: query.data },
      { userId: session.user.id, requestId, signal: request.signal },
    );
    return NextResponse.json({ ...result, requestId });
  } catch (error) {
    if (error instanceof ToolExecutionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Kyorah web research request failed");
    return NextResponse.json({ error: "Não foi possível concluir a pesquisa." }, { status: 502 });
  }
}
