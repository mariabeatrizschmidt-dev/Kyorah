import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { readOwnedAttachment } from "@/lib/files/storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  const attachmentId = z.string().uuid().safeParse(
    new URL(request.url).searchParams.get("attachmentId"),
  );
  if (!attachmentId.success) {
    return NextResponse.json({ error: "Identificador de arquivo inválido." }, { status: 400 });
  }

  try {
    const attachment = await readOwnedAttachment(session.user.id, attachmentId.data);
    if (!attachment) {
      return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
    }
    const safeFilename = encodeURIComponent(attachment.filename)
      .replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    const inline = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(attachment.contentType);
    return new Response(new Uint8Array(attachment.data), {
      headers: {
        "Content-Type": attachment.contentType,
        "Content-Length": String(attachment.byteSize),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${safeFilename}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    console.error("Kyorah attachment retrieval failed", {
      error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
    });
    return NextResponse.json({ error: "Não foi possível recuperar o arquivo." }, { status: 503 });
  }
}
