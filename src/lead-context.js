export const LEAD_CONTEXT_STORAGE_KEY = "adopt_funnel_lead_context";

export function saveLeadContext(result = {}, storage = globalThis.sessionStorage) {
  if (!result.lead_id) return null;

  const context = { lead_id: result.lead_id };

  try {
    storage?.setItem(LEAD_CONTEXT_STORAGE_KEY, JSON.stringify(context));
  } catch (error) {
    return context;
  }

  return context;
}

export function loadLeadContext(storage = globalThis.sessionStorage) {
  try {
    const saved = storage?.getItem(LEAD_CONTEXT_STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch (error) {
    return null;
  }
}

export async function sendAppointmentConfirmation(context, skedPayload, options = {}) {
  if (!context?.lead_id) return false;

  const endpoint = options.endpoint || "/api/appointments/confirm";
  const body = JSON.stringify({
    lead_id: context.lead_id,
    sked_payload: skedPayload || {},
  });

  if (!options.fetcher && globalThis.navigator?.sendBeacon) {
    const blob = new Blob([body], { type: "application/json" });
    return globalThis.navigator.sendBeacon(endpoint, blob);
  }

  const fetcher = options.fetcher || fetch;
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  });

  return response.ok !== false;
}
