import type { Config, Context } from "@netlify/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { userData } from "../../db/schema.js";
import { json, verifyUser } from "../shared/auth.js";

const MAX_BYTES = 8 * 1024 * 1024;

// Mirrors the app's own check: does this state hold anything the user entered?
function hasContent(s: any): boolean {
  if (!s || typeof s !== "object") return false;
  const list = (k: string) => Array.isArray(s[k]) && s[k].length > 0;
  if (["weights", "workouts", "cardio", "foods", "supplements", "customExercises", "chat", "bodyScans"].some(list)) return true;
  if (s.active) return true;
  if (s.profile && (s.profile.onboarded || s.profile.goals || s.profile.age || s.profile.heightIn)) return true;
  return Object.values(s.days || {}).some(
    (d: any) => d && ((d.food && d.food.length) || (d.water && d.water.length) || d.steps || (d.sleep && (d.sleep.bed || d.sleep.wake))),
  );
}

const current = async (userId: string) => {
  const [row] = await db
    .select({ data: userData.data, rev: userData.rev, updatedAt: userData.updatedAt })
    .from(userData)
    .where(eq(userData.userId, userId));
  return row || null;
};

async function handleSync(req: Request, userId: string) {
  if (req.method === "GET") {
    const row = await current(userId);
    return json(row ? { data: row.data, rev: row.rev, updatedAt: row.updatedAt } : { data: null, rev: 0 });
  }

  if (req.method === "PUT") {
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: "Data is too large to sync." }, 413);
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "Invalid JSON." }, 400);
    }
    const data = body && body.data;
    const baseRev = Number(body && body.baseRev) || 0;
    const force = body && body.force === true;
    if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.settings !== "object" || typeof data.days !== "object") {
      return json({ error: "That isn't valid app data." }, 400);
    }
    if (data.settings) data.settings.apiKey = ""; // personal API keys stay on the user's device

    const existing = await current(userId);
    const conflict = (reason: string) => json({ reason, data: existing?.data ?? null, rev: existing?.rev ?? 0, updatedAt: existing?.updatedAt }, 409);

    // Never replace saved data with a blank state unless the user explicitly asked (erase all / import).
    if (!force && existing && !hasContent(data) && hasContent(existing.data)) return conflict("empty");

    if (!existing) {
      const [row] = await db
        .insert(userData)
        .values({ userId, data, rev: 1 })
        .onConflictDoNothing()
        .returning({ rev: userData.rev, updatedAt: userData.updatedAt });
      if (row) return json(row);
      return conflict("stale");
    }

    const expected = force ? existing.rev : baseRev;
    const [row] = await db
      .update(userData)
      .set({ data, rev: sql`${userData.rev} + 1`, updatedAt: new Date() })
      .where(and(eq(userData.userId, userId), eq(userData.rev, expected)))
      .returning({ rev: userData.rev, updatedAt: userData.updatedAt });
    if (row) return json(row);
    const latest = await current(userId);
    return json({ reason: "stale", data: latest?.data ?? null, rev: latest?.rev ?? 0, updatedAt: latest?.updatedAt }, 409);
  }

  return json({ error: "Method not allowed." }, 405);
}

export default async (req: Request, _context: Context) => {
  const { pathname } = new URL(req.url);
  if (pathname === "/api/health") return json({ ok: true });
  if (pathname !== "/api/sync") return json({ error: "Not found." }, 404);

  let user: { id: string } | null;
  try {
    user = await verifyUser(req);
  } catch {
    return json({ error: "Sign-in service is unreachable. Try again shortly." }, 503);
  }
  if (!user) return json({ error: "Sign in to sync your data." }, 401);

  try {
    return await handleSync(req, user.id);
  } catch (e) {
    console.error("sync failed", e instanceof Error ? e.message : e);
    return json({ error: "The server had a problem saving your data. It is still safe on your device." }, 500);
  }
};

export const config: Config = { path: ["/api/sync", "/api/health"] };
