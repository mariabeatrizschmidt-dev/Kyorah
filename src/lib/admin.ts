
import "server-only";

import { auth } from "@/auth";

const ADMIN_EMAIL = "evorian.core@gmail.com";

/**
 * Verifica se um endereço pertence ao administrador autorizado.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === ADMIN_EMAIL;
}

/**
 * Retorna a sessão somente quando pertence ao administrador.
 * A autorização acontece exclusivamente no servidor.
 */
export async function getAdminSession() {
  const session = await auth();

  if (!session?.user?.id || !isAdminEmail(session.user.email)) {
    return null;
  }

  return session;
}

/**
 * Verifica se a sessão atual possui privilégios administrativos.
 */
export async function isAdmin(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}
