import type { NextAuthOptions } from "next-auth";
import GitHubProvider from "next-auth/providers/github";
import GoogleProvider from "next-auth/providers/google";
import { getDb, users } from "./index";
import { getAuthSecret } from "./tokens";

export function getAuthOptions(): NextAuthOptions {
  const providers: NextAuthOptions["providers"] = [];

  if (process.env.GITHUB_ID && process.env.GITHUB_SECRET) {
    providers.push(
      GitHubProvider({
        clientId: process.env.GITHUB_ID,
        clientSecret: process.env.GITHUB_SECRET,
      }),
    );
  }

  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.push(
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      }),
    );
  }

  return {
    secret: getAuthSecret(),
    session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
    providers,
    callbacks: {
      async jwt({ token, user }) {
        if (user?.email) {
          try {
            const [dbUser] = await getDb()
              .insert(users)
              .values({
                email: user.email,
                name: user.name ?? null,
                image: user.image ?? null,
              })
              .onConflictDoUpdate({
                target: users.email,
                set: {
                  name: user.name ?? null,
                  image: user.image ?? null,
                },
              })
              .returning();
            if (dbUser) {
              token.sub = dbUser.id;
              (token as Record<string, unknown>).userId = dbUser.id;
            }
          } catch {
            // Keep existing OAuth subject if DB is temporarily unreachable
          }
        }
        return token;
      },
      async session({ session, token }) {
        const id =
          typeof (token as { userId?: unknown }).userId === "string"
            ? (token as { userId: string }).userId
            : token.sub;
        if (session.user && id) {
          (session.user as Record<string, unknown>).id = id;
        }
        return session;
      },
    },
  };
}
