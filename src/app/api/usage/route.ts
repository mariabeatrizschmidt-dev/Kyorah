import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUsageSummary } from "@/lib/usage";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  try {
    return NextResponse.json(await getUsageSummary(session.user.id));
  } catch (error) {
    console.error("Kyorah usage query failed", error);
    return NextResponse.json({ error: "Não foi possível carregar o uso." }, { status: 503 });
  }
}
