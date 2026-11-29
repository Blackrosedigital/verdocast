import { NextResponse } from "next/server";
import { ingestResults } from "@/jobs/ingest-results";

// Always run fresh; never cached.
export const dynamic = "force-dynamic";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401 },
    );
  }
  const summary = await ingestResults();
  // A failed run (provider refused us, key missing) answers 502 so the cron
  // invocation shows as failed in Vercel instead of a green 200 that hides it.
  return NextResponse.json(summary, { status: summary.ok ? 200 : 502 });
}

// Vercel Cron invokes via GET; allow POST for manual triggers too.
export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
