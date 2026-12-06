// Verifies a Netlify Identity access token by asking this site's Identity service who it belongs to.
// Valid tokens are cached briefly so a burst of sync calls doesn't re-check every time.
const cache = new Map<string, { id: string; until: number }>();

function tokenFrom(req: Request): string | null {
  const h = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  if (m) return m[1].trim();
  const c = /(?:^|;\s*)nf_jwt=([^;]+)/.exec(req.headers.get("cookie") || "");
  return c ? decodeURIComponent(c[1]) : null;
}

function expiryOf(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return Number(payload.exp) * 1000 || 0;
  } catch {
    return 0;
  }
}

export async function verifyUser(req: Request): Promise<{ id: string } | null> {
  const token = tokenFrom(req);
  if (!token || token.split(".").length !== 3) return null;
  const exp = expiryOf(token);
  if (exp && exp < Date.now()) return null;
  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return { id: hit.id };

  const origin = new URL(req.url).origin;
  const base = origin.startsWith("https://") ? origin : process.env.URL || origin;
  let res: Response;
  try {
    res = await fetch(new URL("/.netlify/identity/user", base), {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error("identity-unreachable");
  }
  if (!res.ok) return null;
  const user = (await res.json().catch(() => null)) as { id?: string } | null;
  if (!user || !user.id) return null;

  if (cache.size > 2000) cache.clear();
  cache.set(token, { id: user.id, until: Math.min(exp || Infinity, Date.now() + 5 * 60_000) });
  return { id: user.id };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
