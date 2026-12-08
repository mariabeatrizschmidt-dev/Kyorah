import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { headers as nextHeaders } from "next/headers";
import { getAppUserId, upsertAppUser } from "@/lib/db";

const googleConfigured = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
);

const authConfig: NextAuthConfig = {
  providers: googleConfigured
    ? [Google({
        clientId: process.env.AUTH_GOOGLE_ID!,
        clientSecret: process.env.AUTH_GOOGLE_SECRET!,
      })]
    : [],
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  callbacks: {
    authorized({ auth }) {
      return !!auth?.user?.id;
    },
    async signIn({ user, account }) {
      if (account?.provider !== "google" || !account.providerAccountId) return false;
      if (!user.email) return false;

      try {
        const appUserId = await upsertAppUser({
          authSubject: `${account.provider}:${account.providerAccountId}`,
          email: user.email,
          displayName: user.name ?? null,
          imageUrl: user.image ?? null,
        });
        // Reuse the UUID returned by the upsert during the initial JWT callback.
        user.id = appUserId;
      } catch {
        console.error("Kyorah user persistence failed");
        return false;
      }
      return true;
    },
    async jwt({ token, account, user }) {
      if (account?.provider === "google" && account.providerAccountId && user?.email) {
        const userId = typeof user.id === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user.id)
          ? user.id
          : await getAppUserId(`${account.provider}:${account.providerAccountId}`);
        if (!userId) throw new Error("AUTH_USER_NOT_PERSISTED");
        token.kyorahUserId = userId;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && typeof token.kyorahUserId === "string") {
        session.user.id = token.kyorahUserId;
      }
      return session;
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(async (request) => {
  // Auth.js runs behind Cloudflare Tunnel over HTTP at the origin. Use the
  // trusted proxy's public scheme so every Auth.js cookie, including PKCE,
  // gets the same HTTPS prefix/attributes on both sign-in and callback.
  const requestHeaders = request?.headers ?? await nextHeaders();
  const forwardedProto = requestHeaders
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim()
    .toLowerCase();
  const requestProtocol = request
    ? new URL(request.url).protocol.replace(":", "")
    : "http";
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : requestProtocol;

  return {
    ...authConfig,
    trustHost: true,
    useSecureCookies: protocol === "https",
  };
});
