import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import {
  createUserMemory,
  deleteUserMemory,
  getMemorySettings,
  listUserMemories,
  setMemoryEnabled,
  updateUserMemory,
} from "@/lib/memory";

const createSchema = z.object({
  category: z.string().trim().min(1).max(60).default("general"),
  content: z.string().trim().min(1).max(2000),
  importance: z.number().int().min(1).max(5).default(3),
}).strict();

const updateSchema = z.object({
  id: z.string().uuid(),
  category: z.string().trim().min(1).max(60).optional(),
  content: z.string().trim().min(1).max(2000).optional(),
  importance: z.number().int().min(1).max(5).optional(),
}).strict().refine(
  (value) =>
    value.category !== undefined ||
    value.content !== undefined ||
    value.importance !== undefined,
  {
    message: "Informe ao menos um campo para atualizar.",
  },
);

const settingsSchema = z.object({
  memoryEnabled: z.boolean(),
}).strict();

const deleteSchema = z.object({
  id: z.string().uuid(),
}).strict();

// Tipo estrutural da sessão necessária para esta rota.
// Evita depender da inferência ambígua de ReturnType<typeof auth>.
type AuthSession = {
  user?: {
    id?: string | null;
  } | null;
} | null;

function getUserId(session: AuthSession): string | null {
  return typeof session?.user?.id === "string"
    ? session.user.id
    : null;
}

function handleError(error: unknown) {
  if (
    error instanceof Error &&
    error.message === "MEMORY_DISABLED"
  ) {
    return NextResponse.json(
      {
        error:
          "Ative a memória nas configurações antes de adicionar informações.",
      },
      { status: 409 },
    );
  }

  console.error("Kyorah memory API failed", error);

  return NextResponse.json(
    {
      error:
        "Não foi possível processar a solicitação de memória.",
    },
    { status: 503 },
  );
}

export async function GET() {
  const session = await auth();
  const userId = getUserId(session);

  if (!userId) {
    return NextResponse.json(
      { error: "Autenticação necessária." },
      { status: 401 },
    );
  }

  try {
    const [settings, memories] = await Promise.all([
      getMemorySettings(userId),
      listUserMemories(userId),
    ]);

    return NextResponse.json({
      settings,
      memories,
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  const session = await auth();
  const userId = getUserId(session);

  if (!userId) {
    return NextResponse.json(
      { error: "Autenticação necessária." },
      { status: 401 },
    );
  }

  try {
    const body: unknown = await request.json();

    const settings = settingsSchema.safeParse(body);

    if (settings.success) {
      const updated = await setMemoryEnabled(
        userId,
        settings.data.memoryEnabled,
      );

      return NextResponse.json({
        settings: updated,
      });
    }

    const parsed = createSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dados inválidos.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const memory = await createUserMemory(
      userId,
      parsed.data,
    );

    return NextResponse.json(
      { memory },
      { status: 201 },
    );
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  const session = await auth();
  const userId = getUserId(session);

  if (!userId) {
    return NextResponse.json(
      { error: "Autenticação necessária." },
      { status: 401 },
    );
  }

  try {
    const parsed = updateSchema.safeParse(
      await request.json(),
    );

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dados inválidos.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { id, ...changes } = parsed.data;

    const memory = await updateUserMemory(
      userId,
      id,
      changes,
    );

    if (!memory) {
      return NextResponse.json(
        { error: "Memória não encontrada." },
        { status: 404 },
      );
    }

    return NextResponse.json({ memory });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: Request) {
  const session = await auth();
  const userId = getUserId(session);

  if (!userId) {
    return NextResponse.json(
      { error: "Autenticação necessária." },
      { status: 401 },
    );
  }

  try {
    const parsed = deleteSchema.safeParse(
      await request.json(),
    );

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            "Informe um identificador de memória válido.",
        },
        { status: 400 },
      );
    }

    const deleted = await deleteUserMemory(
      userId,
      parsed.data.id,
    );

    if (!deleted) {
      return NextResponse.json(
        { error: "Memória não encontrada." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
    });
  } catch (error) {
    return handleError(error);
  }
}