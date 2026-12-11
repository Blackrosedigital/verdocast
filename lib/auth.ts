import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/db";

/** Current authenticated user, or null. */
export async function getUser(): Promise<User | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}

/**
 * Require an authenticated user. If signed out, redirect to sign-in returning to
 * `next` (so members land back where they were) — or home when no `next` given.
 */
export async function requireUser(next?: string): Promise<User> {
  const user = await getUser();
  if (!user) {
    redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/");
  }
  return user;
}

/**
 * Require an admin. In v1 every authenticated user is the admin of the org(s)
 * they own; per-org authorization is hardened with RLS in PR 9.
 */
export async function requireAdmin(): Promise<User> {
  return requireUser();
}

/**
 * Site super-admin — for the private stats dashboard. Set SUPERADMIN_EMAILS
 * (comma-separated). There is deliberately no hardcoded fallback: the repo is
 * public, and a default list tells an attacker exactly whose account to target.
 * Unset means nobody is a super-admin.
 */
export function isSuperAdmin(email: string | null | undefined): boolean {
  const list = (process.env.SUPERADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return !!email && list.includes(email.toLowerCase());
}
