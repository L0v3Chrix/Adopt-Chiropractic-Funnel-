export const LEAD_STATUSES = new Set([
  "unbooked",
  "needs_follow_up",
  "follow_up_needed",
  "booked",
  "not_interested",
  "bad_contact",
  "unresponsive",
]);

export const FOLLOW_UP_CADENCE_HOURS = [24, 72, 48];

export const TERMINAL_CALL_OUTCOMES = new Set(["booked", "not_interested", "bad_number"]);

export const FOLLOW_UP_CALL_OUTCOMES = new Set([
  "no_answer",
  "voicemail",
  "reached",
  "follow_up_needed",
]);

export function buildLeadId(random = Math.random) {
  const bytes = new Uint32Array(2);

  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
    return `lead_${Date.now().toString(36)}_${bytes[0].toString(36)}${bytes[1].toString(36)}`;
  }

  return `lead_${Date.now().toString(36)}_${String(random()).slice(2, 12)}`;
}

export function buildLeadRecord(payload = {}, options = {}) {
  const id = payload.lead_id || payload.id || options.leadIdFactory?.() || buildLeadId();
  const submittedAt = payload.submitted_at || options.now?.().toISOString() || new Date().toISOString();

  return {
    id,
    submitted_at: submittedAt,
    offer: payload.offer || "47 Voucher",
    page: payload.page || "new_patient",
    claimant: payload.claimant || "",
    symptoms: payload.symptoms || "",
    symptom_duration: payload.symptom_duration || payload.symptomDuration || "",
    full_name: payload.full_name || payload.fullName || "",
    phone: String(payload.phone || "").replace(/\D/g, "").slice(0, 10),
    email: payload.email || "",
    date_of_birth: payload.date_of_birth || payload.dateOfBirth || "",
    utm_source: payload.utm_source || "",
    utm_medium: payload.utm_medium || "",
    utm_campaign: payload.utm_campaign || "",
    utm_term: payload.utm_term || "",
    utm_content: payload.utm_content || "",
    gclid: payload.gclid || "",
    gbraid: payload.gbraid || "",
    wbraid: payload.wbraid || "",
    fbclid: payload.fbclid || "",
    msclkid: payload.msclkid || "",
    status: normalizeStatus(payload.status || "unbooked"),
    appointment_confirmed_at: payload.appointment_confirmed_at || null,
    appointment_date: payload.appointment_date || "",
    last_call_outcome: payload.last_call_outcome || "",
    last_call_at: payload.last_call_at || null,
    next_follow_up_at: payload.next_follow_up_at || null,
    contact_attempt_count: Number(payload.contact_attempt_count || 0),
    unresponsive_at: payload.unresponsive_at || null,
    alert_15_sent_at: payload.alert_15_sent_at || null,
    source_payload: payload,
  };
}

export function normalizeStatus(status) {
  const normalized = String(status || "unbooked").trim().toLowerCase();
  return LEAD_STATUSES.has(normalized) ? normalized : "unbooked";
}

export function getNextAttemptNumber(lead = {}) {
  return Math.min(Number(lead.contact_attempt_count || 0) + 1, 3);
}

export function getFollowUpCadenceHours(lead = {}) {
  const attemptIndex = Math.min(Number(lead.contact_attempt_count || 0), FOLLOW_UP_CADENCE_HOURS.length - 1);
  return FOLLOW_UP_CADENCE_HOURS[attemptIndex];
}

export function buildNextFollowUpAt(lead = {}, options = {}) {
  const now = options.now?.() || new Date();
  const hours = getFollowUpCadenceHours(lead);
  return new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
}

export function shouldMoveToUnresponsive({ outcome, nextAttemptCount } = {}) {
  const normalized = String(outcome || "").trim();
  return FOLLOW_UP_CALL_OUTCOMES.has(normalized) && Number(nextAttemptCount) >= 3;
}

export function statusFromCallOutcome(outcome, options = {}) {
  const normalized = String(outcome || "").trim();

  if (normalized === "booked") return "booked";
  if (normalized === "not_interested") return "not_interested";
  if (normalized === "bad_number") return "bad_contact";

  if (shouldMoveToUnresponsive({ outcome: normalized, nextAttemptCount: options.nextAttemptCount })) {
    return "unresponsive";
  }

  if (FOLLOW_UP_CALL_OUTCOMES.has(normalized)) return "needs_follow_up";
  return "unbooked";
}
