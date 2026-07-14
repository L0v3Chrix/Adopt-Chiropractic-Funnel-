import { buildLeadRecord } from "./_lib/leads.js";
import { methodNotAllowed, readJsonBody, sendJson } from "./_lib/http.js";
import { buildMetaEventId, sendMetaCapiEvent } from "./_lib/meta-capi.js";
import { postSheetAction } from "./_lib/sheets.js";
import { upsertLead } from "./_lib/supabase.js";

export async function handleLeadRequest(req, res, options = {}) {
  if (req.method !== "POST") {
    return methodNotAllowed(res);
  }

  const payload = await readJsonBody(req);
  const lead = buildLeadRecord(payload, options);
  const supabase = await upsertLead(lead, options);
  const sheet = await postSheetAction("upsert_lead", { lead }, options);
  const meta =
    supabase.ok === true
      ? await sendMetaCapiEvent("Lead", {
          ...options,
          request: req,
          eventSourceUrl: "https://new.chiropractorinlongview.com/",
          eventId: buildMetaEventId("Lead", lead.id),
          customData: {
            content_name: "Adopt Chiropractic $47 Voucher",
            currency: "USD",
            status: "submitted",
          },
        })
      : { ok: false, skipped: true, reason: "supabase_lead_not_saved" };

  return sendJson(res, 200, {
    ok: true,
    lead_id: lead.id,
    supabase,
    sheet,
    meta,
  });
}

export default function handler(req, res) {
  return handleLeadRequest(req, res);
}
