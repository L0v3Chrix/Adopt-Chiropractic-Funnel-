import { methodNotAllowed, readJsonBody, sendJson } from "../_lib/http.js";
import { buildMetaEventId, sendMetaCapiEvent } from "../_lib/meta-capi.js";
import { postSheetAction } from "../_lib/sheets.js";
import { insertAppointment, updateLead } from "../_lib/supabase.js";

export async function handleAppointmentConfirmRequest(req, res, options = {}) {
  if (req.method !== "POST") {
    return methodNotAllowed(res);
  }

  const body = await readJsonBody(req);
  const leadId = body.lead_id || body.leadId;

  if (!leadId) {
    return sendJson(res, 400, { ok: false, error: "missing_lead_id" });
  }

  const now = options.now?.() || new Date();
  const skedPayload = body.sked_payload || body.skedPayload || {};
  const appointment = {
    lead_id: leadId,
    confirmed_at: now.toISOString(),
    appointment_date: skedPayload.date || skedPayload.systemDate || "",
    sked_payload: skedPayload,
  };

  const leadUpdate = await updateLead(
    leadId,
    {
      status: "booked",
      appointment_confirmed_at: appointment.confirmed_at,
      appointment_date: appointment.appointment_date,
      sked_payload: skedPayload,
      updated_at: appointment.confirmed_at,
    },
    options
  );
  const supabaseAppointment = await insertAppointment(appointment, options);
  const sheet = await postSheetAction("record_appointment", { appointment }, options);
  const meta =
    leadUpdate.ok === true && supabaseAppointment.ok === true
      ? await sendMetaCapiEvent("Schedule", {
          ...options,
          request: req,
          eventSourceUrl: "https://new.chiropractorinlongview.com/booking",
          eventId: buildMetaEventId("Schedule", leadId),
          customData: {
            content_name: "Adopt Chiropractic New Patient Appointment",
            status: "confirmed",
          },
        })
      : { ok: false, skipped: true, reason: "appointment_not_saved" };

  return sendJson(res, 200, {
    ok: true,
    lead_id: leadId,
    supabase: {
      lead: leadUpdate,
      appointment: supabaseAppointment,
    },
    sheet,
    meta,
  });
}

export default function handler(req, res) {
  return handleAppointmentConfirmRequest(req, res);
}
