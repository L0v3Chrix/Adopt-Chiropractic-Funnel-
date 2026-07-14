import { getSheetWebhookUrl } from "./env.js";

export async function postSheetAction(action, payload, options = {}) {
  const fetcher = options.fetcher || fetch;
  const url = options.url || getSheetWebhookUrl(options.env);
  const bodyPayload = action === "upsert_lead" && payload.lead ? { action, ...payload.lead, lead: payload.lead } : { action, ...payload };

  if (!url) {
    return { ok: false, skipped: true, reason: "missing_sheet_webhook_url" };
  }

  const response = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(bodyPayload),
  });

  return { ok: response.ok, status: response.status || 200 };
}
