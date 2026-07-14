import { requireAdmin } from "../_lib/auth.js";
import { methodNotAllowed, readJsonBody, sendJson } from "../_lib/http.js";
import { normalizeStatus } from "../_lib/leads.js";
import { postSheetAction } from "../_lib/sheets.js";
import { insertStatusEvent, updateLead } from "../_lib/supabase.js";

export async function handleStatusRequest(req, res, options = {}) {
  if (req.method !== "POST") {
    return methodNotAllowed(res);
  }

  const admin = await requireAdmin(req, options);
  if (!admin.ok) {
    return sendJson(res, admin.status, { ok: false, error: admin.error });
  }

  const body = await readJsonBody(req);
  const leadId = req.query?.lead_id || req.query?.leadId || body.lead_id || body.leadId;
  if (!leadId) {
    return sendJson(res, 400, { ok: false, error: "missing_lead_id" });
  }

  const now = options.now?.() || new Date();
  const status = normalizeStatus(body.status);
  const event = {
    lead_id: leadId,
    status,
    notes: body.notes || "",
    staff_email: admin.user.email,
    created_at: now.toISOString(),
  };

  const lead = await updateLead(leadId, { status, updated_at: event.created_at }, options);
  const statusEvent = await insertStatusEvent(event, options);
  const sheet = await postSheetAction("record_status", { status_event: event }, options);

  return sendJson(res, 200, { ok: true, lead_id: leadId, supabase: { lead, status_event: statusEvent }, sheet });
}

export default function handler(req, res) {
  return handleStatusRequest(req, res);
}
