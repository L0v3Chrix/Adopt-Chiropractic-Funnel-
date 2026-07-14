import { getAllowedAdminEmails, hasSupabasePublicConfig } from "./env.js";

export function getBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || "";
  const match = String(header).match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : "";
}

export async function requireAdmin(req, options = {}) {
  const env = options.env || process.env;
  const fetcher = options.fetcher || fetch;
  const token = getBearerToken(req);

  if (!token) {
    return { ok: false, status: 401, error: "missing_bearer_token" };
  }

  if (!hasSupabasePublicConfig(env)) {
    return { ok: false, status: 503, error: "missing_supabase_auth_config" };
  }

  const response = await fetcher(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    return { ok: false, status: 401, error: "invalid_token" };
  }

  const user = await response.json();
  const email = String(user.email || "").toLowerCase();
  const allowedEmails = getAllowedAdminEmails(env);

  if (!allowedEmails.includes(email)) {
    return { ok: false, status: 403, error: "email_not_allowed" };
  }

  return { ok: true, user: { ...user, email } };
}
