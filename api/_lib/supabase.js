import { hasSupabaseAdminConfig } from "./env.js";

export async function supabaseRequest(path, options = {}) {
  const env = options.env || process.env;
  const fetcher = options.fetcher || fetch;

  if (!hasSupabaseAdminConfig(env)) {
    return { ok: false, skipped: true, reason: "missing_supabase_config" };
  }

  const response = await fetcher(`${env.SUPABASE_URL}${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
      ...(options.headers || {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const text = await response.text?.();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (error) {
      data = text;
    }
  } else if (response.json) {
    data = await response.json();
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

export async function upsertLead(lead, options = {}) {
  return supabaseRequest("/rest/v1/leads", {
    ...options,
    method: "POST",
    prefer: "resolution=merge-duplicates,return=representation",
    body: lead,
  });
}

export async function updateLead(leadId, patch, options = {}) {
  return supabaseRequest(`/rest/v1/leads?id=eq.${encodeURIComponent(leadId)}`, {
    ...options,
    method: "PATCH",
    body: patch,
  });
}

export async function getLeadById(leadId, options = {}) {
  const params = new URLSearchParams({
    select: "*",
    id: `eq.${leadId}`,
    limit: "1",
  });
  const result = await supabaseRequest(`/rest/v1/leads?${params}`, options);

  return {
    ...result,
    data: Array.isArray(result.data) ? result.data[0] || null : null,
  };
}

export async function insertAppointment(appointment, options = {}) {
  return supabaseRequest("/rest/v1/appointments", {
    ...options,
    method: "POST",
    body: appointment,
  });
}

export async function insertCallAttempt(callAttempt, options = {}) {
  return supabaseRequest("/rest/v1/call_attempts", {
    ...options,
    method: "POST",
    body: callAttempt,
  });
}

export async function insertStatusEvent(statusEvent, options = {}) {
  return supabaseRequest("/rest/v1/status_events", {
    ...options,
    method: "POST",
    body: statusEvent,
  });
}

export async function listLeads(options = {}) {
  const params = new URLSearchParams({
    select: "*",
    order: "submitted_at.desc",
    limit: "200",
  });

  if (options.status && options.status !== "all") {
    params.set("status", `eq.${options.status}`);
  }

  return supabaseRequest(`/rest/v1/leads?${params}`, options);
}
