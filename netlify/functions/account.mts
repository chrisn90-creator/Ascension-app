import type { Config } from "@netlify/functions";
import { admin } from "@netlify/identity";
import { eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { userData } from "../../db/schema.js";
import { json, verifyUser } from "../shared/auth.js";

// Deletes the signed-in user's account: their cloud data first, then their login.
// This runs as a Netlify Function because only Functions receive the Identity admin token.
export default async (req: Request) => {
  if (req.method !== "DELETE") return json({ error: "Method not allowed." }, 405);

  let user: { id: string } | null;
  try {
    user = await verifyUser(req);
  } catch {
    return json({ error: "Sign-in service is unreachable. Try again shortly." }, 503);
  }
  if (!user) return json({ error: "Sign in again to delete your account." }, 401);

  try {
    await db.delete(userData).where(eq(userData.userId, user.id));
  } catch (e) {
    console.error("account data delete failed", e instanceof Error ? e.message : e);
    return json({ error: "Could not delete your data. Nothing was removed. Try again." }, 500);
  }

  try {
    await admin.deleteUser(user.id);
  } catch (e: any) {
    if (e && e.status !== 404) {
      console.error("identity delete failed", e instanceof Error ? e.message : e);
      return json({ error: "Your data was deleted, but the login could not be removed. Try again or contact support." }, 502);
    }
  }
  return json({ deleted: true });
};

export const config: Config = { path: "/api/account" };
