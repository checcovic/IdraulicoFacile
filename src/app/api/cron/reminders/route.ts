import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron";
import { runReminders } from "@/lib/reminders/processor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const stats = await runReminders();
    return NextResponse.json({ ok: true, stats });
  } catch (e) {
    console.error("[cron/reminders]", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
