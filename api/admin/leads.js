import { requireAdmin } from "../_lib/auth.js";
import { methodNotAllowed, sendJson } from "../_lib/http.js";
import { listLeads } from "../_lib/supabase.js";

export async function handleAdminLeadsRequest(req, res, options = {}) {
  if (req.method !== "GET") {
    return methodNotAllowed(res, "GET");
  }

  const admin = await requireAdmin(req, options);
  if (!admin.ok) {
    return sendJson(res, admin.status, { ok: false, error: admin.error });
  }

  const status = req.query?.status || "all";
  const result = await listLeads({ ...options, status });

  if (!result.ok) {
    return sendJson(res, result.skipped ? 503 : 502, {
      ok: false,
      error: result.reason || "lead_query_failed",
    });
  }

  return sendJson(res, 200, { ok: true, leads: result.data || [] });
}

export default function handler(req, res) {
  return handleAdminLeadsRequest(req, res);
}
