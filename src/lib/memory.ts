import { getDb } from "@/lib/db";

export type MemorySource = "user" | "assistant" | "system" | "imported";

export type UserMemory = {
  id: string;
  category: string;
  content: string;
  importance: number;
  source: MemorySource;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
};

export type MemorySettings = {
  memoryEnabled: boolean;
  updatedAt: string;
};

export type CreateMemoryInput = {
  category: string;
  content: string;
  importance?: number;
  source?: MemorySource;
};

export type UpdateMemoryInput = {
  category?: string;
  content?: string;
  importance?: number;
};

type MemoryRow = {
  id: string;
  category: string;
  content: string;
  importance: number;
  source: MemorySource;
  created_at: Date | string;
  updated_at: Date | string;
  last_used_at: Date | string | null;
  expires_at: Date | string | null;
};

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;

  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function mapMemory(row: MemoryRow): UserMemory {
  return {
    id: row.id,
    category: row.category,
    content: row.content,
    importance: Number(row.importance),
    source: row.source,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    lastUsedAt: toIso(row.last_used_at),
    expiresAt: toIso(row.expires_at),
  };
}

export async function getMemorySettings(
  userId: string,
): Promise<MemorySettings> {
  const db = getDb();

  const rows = await db`
    INSERT INTO user_memory_settings (user_id)
    VALUES (${userId})
    ON CONFLICT (user_id)
    DO UPDATE SET user_id = EXCLUDED.user_id
    RETURNING memory_enabled, updated_at
  `;

  const row = rows[0];

  if (!row) {
    throw new Error("MEMORY_SETTINGS_UNAVAILABLE");
  }

  return {
    memoryEnabled: row.memory_enabled === true,
    updatedAt: toIso(row.updated_at as Date | string)!,
  };
}

export async function setMemoryEnabled(
  userId: string,
  enabled: boolean,
): Promise<MemorySettings> {
  const db = getDb();

  const rows = await db`
    INSERT INTO user_memory_settings (user_id, memory_enabled)
    VALUES (${userId}, ${enabled})
    ON CONFLICT (user_id)
    DO UPDATE SET
      memory_enabled = EXCLUDED.memory_enabled,
      updated_at = NOW()
    RETURNING memory_enabled, updated_at
  `;

  const row = rows[0];

  if (!row) {
    throw new Error("MEMORY_SETTINGS_UPDATE_FAILED");
  }

  return {
    memoryEnabled: row.memory_enabled === true,
    updatedAt: toIso(row.updated_at as Date | string)!,
  };
}

export async function listUserMemories(
  userId: string,
  limit = 100,
): Promise<UserMemory[]> {
  const db = getDb();

  const safeLimit = Math.min(
    Math.max(Math.trunc(limit), 1),
    200,
  );

  const rows = await db`
    SELECT
      id,
      category,
      content,
      importance,
      source,
      created_at,
      updated_at,
      last_used_at,
      expires_at
    FROM user_memories
    WHERE user_id = ${userId}
      AND (expires_at IS NULL OR expires_at > NOW())
    ORDER BY importance DESC, updated_at DESC
    LIMIT ${safeLimit}
  `;

  return (rows as unknown as MemoryRow[]).map(mapMemory);
}

export async function createUserMemory(
  userId: string,
  input: CreateMemoryInput,
): Promise<UserMemory> {
  const db = getDb();

  const settings = await getMemorySettings(userId);

  if (!settings.memoryEnabled) {
    throw new Error("MEMORY_DISABLED");
  }

  const rows = await db`
    INSERT INTO user_memories (
      user_id,
      category,
      content,
      importance,
      source
    )
    VALUES (
      ${userId},
      ${input.category},
      ${input.content},
      ${input.importance ?? 3},
      ${input.source ?? "user"}
    )
    RETURNING
      id,
      category,
      content,
      importance,
      source,
      created_at,
      updated_at,
      last_used_at,
      expires_at
  `;

  const row = rows[0] as unknown as MemoryRow | undefined;

  if (!row) {
    throw new Error("MEMORY_CREATE_FAILED");
  }

  return mapMemory(row);
}

export async function updateUserMemory(
  userId: string,
  memoryId: string,
  input: UpdateMemoryInput,
): Promise<UserMemory | null> {
  const db = getDb();

  const rows = await db`
    UPDATE user_memories
    SET
      category = COALESCE(${input.category ?? null}, category),
      content = COALESCE(${input.content ?? null}, content),
      importance = COALESCE(${input.importance ?? null}, importance),
      updated_at = NOW()
    WHERE id = ${memoryId}
      AND user_id = ${userId}
    RETURNING
      id,
      category,
      content,
      importance,
      source,
      created_at,
      updated_at,
      last_used_at,
      expires_at
  `;

  const row = rows[0] as unknown as MemoryRow | undefined;

  return row ? mapMemory(row) : null;
}

export async function deleteUserMemory(
  userId: string,
  memoryId: string,
): Promise<boolean> {
  const db = getDb();

  const rows = await db`
    DELETE FROM user_memories
    WHERE id = ${memoryId}
      AND user_id = ${userId}
    RETURNING id
  `;

  return rows.length > 0;
}