import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

export type AppUserProfile = {
  authSubject: string;
  email: string;
  displayName: string | null;
  imageUrl: string | null;
};

let cachedDb: NeonQueryFunction<false, false> | undefined;

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_NOT_CONFIGURED");
  cachedDb ??= neon(url);
  return cachedDb;
}

export async function upsertAppUser(profile: AppUserProfile): Promise<string> {
  const db = getDb();
  const rows = await db`
    INSERT INTO app_users (auth_subject, email, display_name, image_url)
    VALUES (${profile.authSubject}, ${profile.email}, ${profile.displayName}, ${profile.imageUrl})
    ON CONFLICT (auth_subject)
    DO UPDATE SET
      email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      image_url = EXCLUDED.image_url,
      updated_at = NOW()
    RETURNING id
  `;
  const userId = rows[0]?.id;
  if (typeof userId !== "string") {
    throw new Error("USER_PERSISTENCE_FAILED");
  }
  return userId;
}

export async function getAppUserId(authSubject: string): Promise<string | null> {
  const db = getDb();
  const rows = await db`
    SELECT id FROM app_users WHERE auth_subject = ${authSubject} LIMIT 1
  `;
  const userId = rows[0]?.id;
  return typeof userId === "string" ? userId : null;
}
