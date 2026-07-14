import { requireAdmin } from "../_lib/auth.js";
import { methodNotAllowed, readJsonBody, sendJson } from "../_lib/http.js";
import { statusFromCallOutcome } from "../_lib/leads.js";
import { postSheetAction } from "../_lib/sheets.js";
import { getLeadById, insertCallAttempt, insertStatusEvent, updateLead } from "../_lib/supabase.js";

export async function handleCallAttemptRequest(req, res, options = {}) {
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
  const currentLead = await getLeadById(leadId, options);
  if (!currentLead.ok) {
    return sendJson(res, currentLead.skipped ? 503 : 502, {
      ok: false,
      error: currentLead.reason || "lead_query_failed",
    });
  }
  if (!currentLead.data) {
    return sendJson(res, 404, { ok: false, error: "lead_not_found" });
  }

  const outcome = body.outcome || "no_answer";
  const nextAttemptCount = Number(currentLead.data.contact_attempt_count || 0) + 1;
  const status = statusFromCallOutcome(outcome, { nextAttemptCount });
  const isTerminal = ["booked", "not_interested", "bad_contact", "unresponsive"].includes(status);
  const nextFollowUpAt = isTerminal ? null : body.next_follow_up_at || null;
  const unresponsiveAt = status === "unresponsive" ? now.toISOString() : currentLead.data.unresponsive_at || null;
  const callAttempt = {
    lead_id: leadId,
    outcome,
    notes: body.notes || "",
    next_follow_up_at: nextFollowUpAt,
    staff_email: admin.user.email,
    created_at: now.toISOString(),
  };
  const statusEvent = {
    lead_id: leadId,
    status,
    notes: body.notes || "",
    staff_email: admin.user.email,
    created_at: callAttempt.created_at,
  };

  const call = await insertCallAttempt(callAttempt, options);
  if (!call.ok) {
    return sendJson(res, call.skipped ? 503 : 502, {
      ok: false,
      error: call.reason || "call_attempt_insert_failed",
    });
  }

  const lead = await updateLead(
    leadId,
    {
      status,
      contact_attempt_count: nextAttemptCount,
      last_call_outcome: callAttempt.outcome,
      last_call_at: callAttempt.created_at,
      next_follow_up_at: nextFollowUpAt,
      unresponsive_at: unresponsiveAt,
      updated_at: callAttempt.created_at,
    },
    options
  );
  if (!lead.ok) {
    return sendJson(res, lead.skipped ? 503 : 502, {
      ok: false,
      error: lead.reason || "lead_update_failed",
    });
  }

  const event = await insertStatusEvent(statusEvent, options);
  if (!event.ok) {
    return sendJson(res, event.skipped ? 503 : 502, {
      ok: false,
      error: event.reason || "status_event_insert_failed",
    });
  }

  const updatedLead = Array.isArray(lead.data) ? lead.data[0] || null : lead.data || null;
  const sheet = await postSheetAction(
    "record_call_attempt",
    { call_attempt: callAttempt, status_event: statusEvent, lead: updatedLead },
    options
  );

  return sendJson(res, 200, { ok: true, lead_id: leadId, lead: updatedLead, supabase: { call, lead, event }, sheet });
}

export default function handler(req, res) {
  return handleCallAttemptRequest(req, res);
}
