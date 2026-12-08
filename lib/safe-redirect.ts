/**
 * Post-login redirect targets come from the URL (`?next=`), so an attacker can
 * set them. Only same-site paths are allowed: a single leading "/", never "//"
 * or "/\" (browsers treat both as protocol-relative, i.e. another host), and no
 * control characters or backslashes that browsers normalise into one of those.
 *
 * Pure: no I/O, so it can be used on the server and in client components.
 */
export function safeNextPath(
  next: string | null | undefined,
  fallback = "/admin",
): string {
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//")) return fallback;
  if (next.includes("\\")) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
