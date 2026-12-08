"use server";

import { signIn } from "@/auth";
import { redirect } from "next/navigation";

export async function signInWithGoogle() {
  if (!process.env.AUTH_GOOGLE_ID || !process.env.AUTH_GOOGLE_SECRET || !process.env.AUTH_SECRET) {
    redirect("/login?error=auth_not_configured");
  }
  if (!process.env.DATABASE_URL) {
    redirect("/login?error=database_not_configured");
  }
  await signIn("google", { redirectTo: "/app" });
}
