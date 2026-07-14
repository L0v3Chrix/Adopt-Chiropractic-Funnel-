export function normalizeHighLevelContact(contact = {}) {
  const fields = contact.all_fields || {};
  const attribution = firstAttribution(fields);
  const pageUrl = parseUrl(attribution.pageUrl);
  const customFields = fields.customFields || {};
  const submittedAt = toIso(contact.createdAt || fields.dateAdded) || new Date(0).toISOString();

  return {
    id: String(contact.id || fields.id || ""),
    submitted_at: submittedAt,
    status: contact.appointments_found ? "booked" : "unbooked",
    offer: "47 Voucher",
    page: "highlevel_import",
    claimant: customFieldValue(customFields, ["Who are you filling this out for?"]),
    symptoms: customFieldValue(customFields, ["What symptoms are you experiencing?"]),
    symptom_duration: customFieldValue(customFields, ["How long have you been experiencing these symptoms?"]),
    full_name: contact.name || fields.contactName || [contact.firstName, contact.lastName].filter(Boolean).join(" "),
    phone: normalizePhone(contact.phone || fields.phone),
    email: contact.email || fields.email || "",
    date_of_birth: toDateOnly(fields.dateOfBirth),
    utm_source: attribution.utmSessionSource || pageUrl?.searchParams.get("utm_source") || "",
    utm_medium: attribution.medium || pageUrl?.searchParams.get("utm_medium") || "",
    utm_campaign: pageUrl?.searchParams.get("utm_campaign") || "",
    utm_term: pageUrl?.searchParams.get("utm_term") || "",
    utm_content: pageUrl?.searchParams.get("utm_content") || "",
    gclid: pageUrl?.searchParams.get("gclid") || "",
    gbraid: pageUrl?.searchParams.get("gbraid") || "",
    wbraid: pageUrl?.searchParams.get("wbraid") || "",
    fbclid: pageUrl?.searchParams.get("fbclid") || "",
    msclkid: pageUrl?.searchParams.get("msclkid") || "",
    appointment_confirmed_at: contact.appointments_found ? submittedAt : null,
    appointment_date: "",
    last_call_outcome: "",
    last_call_at: null,
    next_follow_up_at: null,
    alert_15_sent_at: null,
    source_payload: {
      import_source: "highlevel_no_appointments_last30d",
      highlevel_contact: contact,
    },
  };
}

export function normalizeHighLevelExport(exportPayload = {}) {
  const leads = [];
  const skipped = [];

  for (const contact of exportPayload.contacts || []) {
    if (contact.appointments_found) {
      skipped.push({ id: contact.id || "", reason: "appointments_found" });
      continue;
    }

    leads.push(normalizeHighLevelContact(contact));
  }

  return {
    leads,
    skipped,
    meta: exportPayload.export_meta || {},
    fieldCatalog: exportPayload.field_catalog || [],
  };
}

export function buildImportSummary({ attempted = 0, imported = 0, failed = 0, dryRun = false, endpoint = "" } = {}) {
  return {
    attempted,
    imported,
    failed,
    dryRun,
    endpoint,
  };
}

function normalizePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits.slice(0, 10);
}

function firstAttribution(fields = {}) {
  return Array.isArray(fields.attributions) && fields.attributions[0] ? fields.attributions[0] : {};
}

function parseUrl(value) {
  try {
    return value ? new URL(value) : null;
  } catch (error) {
    return null;
  }
}

function customFieldValue(customFields = {}, candidates = []) {
  const entry = Object.entries(customFields).find(([key]) =>
    candidates.some((candidate) => key.trim().toLowerCase().includes(candidate.trim().toLowerCase()))
  );

  const value = entry?.[1];
  return value?.fieldValueString || value?.value || "";
}

function toIso(value) {
  if (!value) return "";
  const date = new Date(Number(value) || value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function toDateOnly(value) {
  const iso = toIso(value);
  return iso ? iso.slice(0, 10) : "";
}
