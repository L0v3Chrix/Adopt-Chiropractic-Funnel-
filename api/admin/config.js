import { getAdminRedirectUrl, getAllowedAdminEmails, hasSupabasePublicConfig } from "../_lib/env.js";
import { sendJson } from "../_lib/http.js";

export function handleAdminConfigRequest(req, res, options = {}) {
  const env = options.env || process.env;

  return sendJson(res, 200, {
    ok: true,
    configured: hasSupabasePublicConfig(env),
    supabase_url: env.SUPABASE_URL || "",
    supabase_anon_key: env.SUPABASE_ANON_KEY || "",
    allowed_emails: getAllowedAdminEmails(env),
    admin_redirect_url: getAdminRedirectUrl(env),
  });
}

export default function handler(req, res) {
  return handleAdminConfigRequest(req, res);
}
