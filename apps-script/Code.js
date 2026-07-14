const DOCTOR_EMAIL = "etxchiro@gmail.com";
const FRONT_DESK_EMAIL = "";
const ALERT_AFTER_MINUTES = 15;
const LEGACY_TRIGGER_HANDLERS = ["processUnbookedLeadAlerts", "sendDailyUnbookedReport"];

const SHEET_CONFIG = {
  Leads: [
    "lead_id",
    "submitted_at",
    "status",
    "offer",
    "page",
    "claimant",
    "symptoms",
    "symptom_duration",
    "full_name",
    "phone",
    "email",
    "date_of_birth",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "gclid",
    "gbraid",
    "wbraid",
    "fbclid",
    "msclkid",
    "appointment_confirmed_at",
    "appointment_date",
    "last_call_outcome",
    "last_call_at",
    "next_follow_up_at",
    "contact_attempt_count",
    "unresponsive_at",
    "alert_15_sent_at",
    "updated_at",
  ],
  Appointments: ["created_at", "lead_id", "confirmed_at", "appointment_date", "sked_payload_json"],
  "Call Attempts": ["created_at", "lead_id", "outcome", "notes", "next_follow_up_at", "staff_email"],
  "Status Events": ["created_at", "lead_id", "status", "notes", "staff_email"],
  "Alert Log": ["created_at", "lead_id", "alert_type", "recipient", "subject"],
  "Daily Reports": ["created_at", "report_date", "recipient", "unbooked_count", "today_count", "carryover_count"],
};

function doGet() {
  setupLeadWorkbook();
  const leads = readObjects_("Leads");
  const unbooked = leads.filter((lead) => isUnbookedLead_(lead));

  return json_({
    ok: true,
    service: "adopt-lead-followup",
    lead_count: leads.length,
    unbooked_count: unbooked.length,
  });
}

function getLeadAutomationDiagnostics() {
  setupLeadWorkbook();
  const now = new Date();
  const cutoff = now.getTime() - ALERT_AFTER_MINUTES * 60 * 1000;
  const leads = readObjects_("Leads");
  const triggers = ScriptApp.getProjectTriggers().map((trigger) => trigger.getHandlerFunction());
  const pendingAlerts = leads.filter((lead) => {
    const submittedAt = Date.parse(lead.submitted_at || "");
    return lead.lead_id && isUnbookedLead_(lead) && !lead.alert_15_sent_at && submittedAt && submittedAt <= cutoff;
  });

  return {
    service: "adopt-lead-followup",
    generated_at: now.toISOString(),
    lead_count: leads.length,
    unbooked_count: leads.filter((lead) => isUnbookedLead_(lead)).length,
    missing_lead_id_count: leads.filter((lead) => !lead.lead_id).length,
    pending_15_min_alert_count: pendingAlerts.length,
    triggers,
    legacy_trigger_count: triggers.filter((handler) => LEGACY_TRIGGER_HANDLERS.indexOf(handler) !== -1).length,
  };
}

function doPost(event) {
  setupLeadWorkbook();
  const request = parsePayload_(event);
  const action = request.action || "upsert_lead";

  if (action === "upsert_lead") {
    const lead = request.lead || normalizeLegacyLead_(request);
    const result = upsertLead_(lead);
    if (result.created) sendNewLeadEmail_(result.lead);
    return json_({ ok: true, action, created: result.created });
  }

  if (action === "record_appointment") {
    recordAppointment_(request.appointment || {});
    return json_({ ok: true, action });
  }

  if (action === "record_call_attempt") {
    recordCallAttempt_(request.call_attempt || {}, request.status_event || {}, request.lead || {});
    return json_({ ok: true, action });
  }

  if (action === "record_status") {
    recordStatus_(request.status_event || {});
    return json_({ ok: true, action });
  }

  if (action === "process_unbooked_alerts") {
    if (!isAutomationAuthorized_(request)) return json_({ ok: false, error: "unauthorized_automation" });
    processUnbookedLeadAlerts();
    return json_({ ok: true, action });
  }

  if (action === "send_daily_report") {
    if (!isAutomationAuthorized_(request)) return json_({ ok: false, error: "unauthorized_automation" });
    sendDailyUnbookedReport();
    return json_({ ok: true, action });
  }

  return json_({ ok: false, error: "unknown_action", action });
}

function setupLeadWorkbook() {
  Object.keys(SHEET_CONFIG).forEach((name) => {
    ensureSheet_(name);
  });
  backfillLegacyLeadRows_();
}

function installLeadTriggers() {
  removeLeadTriggers();
}

function removeLeadTriggers() {
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    const fn = trigger.getHandlerFunction();
    if (LEGACY_TRIGGER_HANDLERS.indexOf(fn) !== -1) {
      ScriptApp.deleteTrigger(trigger);
    }
  });
}

function processUnbookedLeadAlerts() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;

  try {
    setupLeadWorkbook();
    const now = new Date();
    const cutoff = now.getTime() - ALERT_AFTER_MINUTES * 60 * 1000;
    const alertedLeadIds = getAlertedLeadIds_("15_min_unbooked");
    const leads = readObjects_("Leads");

    leads.forEach((lead) => {
      const leadId = lead.lead_id;
      const submittedAt = Date.parse(lead.submitted_at || "");
      if (!leadId || !isUnbookedLead_(lead) || lead.alert_15_sent_at || !submittedAt || submittedAt > cutoff) return;

      if (alertedLeadIds[String(leadId)]) {
        updateLeadFields_(leadId, { alert_15_sent_at: now.toISOString(), updated_at: now.toISOString() });
        return;
      }

      const timestamp = now.toISOString();
      if (!updateLeadFields_(leadId, { alert_15_sent_at: timestamp, updated_at: timestamp })) return;

      const subject = `Unbooked Adopt lead after ${ALERT_AFTER_MINUTES} minutes: ${lead.full_name || "Unknown"}`;
      sendEmail_({
        subject,
        body: buildUnbookedLeadText_(lead),
        htmlBody: buildUnbookedLeadHtml_(lead),
        replyTo: lead.email || DOCTOR_EMAIL,
      });

      appendObject_("Alert Log", {
        created_at: timestamp,
        lead_id: leadId,
        alert_type: "15_min_unbooked",
        recipient: recipients_(),
        subject,
      });
      alertedLeadIds[String(leadId)] = true;
    });
  } finally {
    lock.releaseLock();
  }
}

function sendDailyUnbookedReport() {
  setupLeadWorkbook();
  const now = new Date();
  const timezone = Session.getScriptTimeZone();
  const today = Utilities.formatDate(now, timezone, "yyyy-MM-dd");
  const unbooked = readObjects_("Leads").filter((lead) => isUnbookedLead_(lead));
  const todayLeads = unbooked.filter((lead) => String(lead.submitted_at || "").slice(0, 10) === today);
  const carryover = unbooked.filter((lead) => String(lead.submitted_at || "").slice(0, 10) !== today);
  const subject = `Adopt unbooked lead report: ${unbooked.length} open`;

  sendEmail_({
    subject,
    body: buildDailyReportText_(todayLeads, carryover),
    htmlBody: buildDailyReportHtml_(todayLeads, carryover),
  });

  appendObject_("Daily Reports", {
    created_at: now.toISOString(),
    report_date: today,
    recipient: recipients_(),
    unbooked_count: unbooked.length,
    today_count: todayLeads.length,
    carryover_count: carryover.length,
  });
}

function upsertLead_(lead) {
  const normalized = normalizeLead_(lead);
  const existingRow = findRowByValue_("Leads", "lead_id", normalized.lead_id);

  if (existingRow) {
    updateRowObject_("Leads", existingRow, normalized);
    return { created: false, lead: normalized };
  } else {
    appendObject_("Leads", normalized);
    return { created: true, lead: normalized };
  }
}

function recordAppointment_(appointment) {
  const createdAt = new Date().toISOString();
  appendObject_("Appointments", {
    created_at: createdAt,
    lead_id: appointment.lead_id,
    confirmed_at: appointment.confirmed_at || createdAt,
    appointment_date: appointment.appointment_date || "",
    sked_payload_json: JSON.stringify(appointment.sked_payload || {}),
  });

  updateLeadFields_(appointment.lead_id, {
    status: "booked",
    appointment_confirmed_at: appointment.confirmed_at || createdAt,
    appointment_date: appointment.appointment_date || "",
    updated_at: createdAt,
  });
}

function recordCallAttempt_(callAttempt, statusEvent, lead) {
  lead = lead || {};
  appendObject_("Call Attempts", callAttempt);

  if (statusEvent && statusEvent.lead_id) {
    recordStatus_(statusEvent);
  }

  updateLeadFields_(callAttempt.lead_id, {
    status: statusEvent.status || "needs_follow_up",
    last_call_outcome: callAttempt.outcome || "",
    last_call_at: callAttempt.created_at || new Date().toISOString(),
    next_follow_up_at: callAttempt.next_follow_up_at || "",
    contact_attempt_count: lead.contact_attempt_count,
    unresponsive_at: lead.unresponsive_at,
    updated_at: new Date().toISOString(),
  });
}

function recordStatus_(event) {
  appendObject_("Status Events", event);
  updateLeadFields_(event.lead_id, {
    status: event.status || "unbooked",
    updated_at: event.created_at || new Date().toISOString(),
  });
}

function normalizeLead_(lead) {
  return {
    lead_id: lead.id || lead.lead_id || Utilities.getUuid(),
    submitted_at: lead.submitted_at || new Date().toISOString(),
    status: lead.status || "unbooked",
    offer: lead.offer || "47 Voucher",
    page: lead.page || "new_patient",
    claimant: lead.claimant || "",
    symptoms: lead.symptoms || "",
    symptom_duration: lead.symptom_duration || "",
    full_name: lead.full_name || "",
    phone: lead.phone || "",
    email: lead.email || "",
    date_of_birth: lead.date_of_birth || "",
    utm_source: lead.utm_source || "",
    utm_medium: lead.utm_medium || "",
    utm_campaign: lead.utm_campaign || "",
    utm_term: lead.utm_term || "",
    utm_content: lead.utm_content || "",
    gclid: lead.gclid || "",
    gbraid: lead.gbraid || "",
    wbraid: lead.wbraid || "",
    fbclid: lead.fbclid || "",
    msclkid: lead.msclkid || "",
    appointment_confirmed_at: lead.appointment_confirmed_at || "",
    appointment_date: lead.appointment_date || "",
    last_call_outcome: lead.last_call_outcome || "",
    last_call_at: lead.last_call_at || "",
    next_follow_up_at: lead.next_follow_up_at || "",
    contact_attempt_count: lead.contact_attempt_count || 0,
    unresponsive_at: lead.unresponsive_at || "",
    alert_15_sent_at: lead.alert_15_sent_at || "",
    updated_at: lead.updated_at || new Date().toISOString(),
  };
}

function normalizeLegacyLead_(payload) {
  return normalizeLead_({
    ...payload,
    lead_id: payload.lead_id || payload.id || Utilities.getUuid(),
  });
}

function isUnbookedLead_(lead) {
  return ["booked", "not_interested", "bad_contact", "unresponsive"].indexOf(String(lead.status || "")) === -1;
}

function sendNewLeadEmail_(lead) {
  const subject = `New Adopt Chiropractic Voucher Lead: ${lead.full_name || "Unknown"}`;
  sendEmail_({
    subject,
    body: buildUnbookedLeadText_(lead),
    htmlBody: buildUnbookedLeadHtml_(lead),
    replyTo: lead.email || DOCTOR_EMAIL,
  });
}

function buildUnbookedLeadText_(lead) {
  return [
    `Name: ${lead.full_name || ""}`,
    `Phone: ${lead.phone || ""}`,
    `Email: ${lead.email || ""}`,
    `Symptoms: ${lead.symptoms || ""}`,
    `Duration: ${lead.symptom_duration || ""}`,
    `Submitted: ${lead.submitted_at || ""}`,
    `Lead ID: ${lead.lead_id || ""}`,
  ].join("\n");
}

function buildUnbookedLeadHtml_(lead) {
  const phone = String(lead.phone || "").replace(/\D/g, "");
  return `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#1f2933">
      <h2 style="margin:0 0 12px">Adopt Chiropractic Lead</h2>
      <p>
        <a href="tel:${safe_(phone)}" style="display:inline-block;background:#3a8ea8;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Call ${safe_(lead.phone)}</a>
        <a href="mailto:${safe_(lead.email)}" style="display:inline-block;margin-left:8px;background:#eef2f5;color:#1f2933;padding:12px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Email Lead</a>
      </p>
      <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:680px">
        <tr><td><strong>Name</strong></td><td>${safe_(lead.full_name)}</td></tr>
        <tr><td><strong>Phone</strong></td><td>${safe_(lead.phone)}</td></tr>
        <tr><td><strong>Email</strong></td><td>${safe_(lead.email)}</td></tr>
        <tr><td><strong>Symptoms</strong></td><td>${safe_(lead.symptoms)}</td></tr>
        <tr><td><strong>Duration</strong></td><td>${safe_(lead.symptom_duration)}</td></tr>
        <tr><td><strong>Submitted</strong></td><td>${safe_(lead.submitted_at)}</td></tr>
        <tr><td><strong>Lead ID</strong></td><td>${safe_(lead.lead_id)}</td></tr>
      </table>
    </div>`;
}

function buildDailyReportText_(todayLeads, carryover) {
  return [
    `Today unbooked: ${todayLeads.length}`,
    formatLeadListText_(todayLeads),
    "",
    `Carryover unbooked: ${carryover.length}`,
    formatLeadListText_(carryover),
  ].join("\n");
}

function buildDailyReportHtml_(todayLeads, carryover) {
  return `
    <div style="font-family:Arial,sans-serif;color:#1f2933">
      <h2>Adopt Chiropractic Unbooked Leads</h2>
      <h3>Today (${todayLeads.length})</h3>
      ${formatLeadListHtml_(todayLeads)}
      <h3>Carryover (${carryover.length})</h3>
      ${formatLeadListHtml_(carryover)}
    </div>`;
}

function formatLeadListText_(leads) {
  if (!leads.length) return "None";
  return leads.map((lead) => `${lead.full_name || "Unknown"} | ${lead.phone || ""} | ${lead.email || ""} | ${lead.status || ""}`).join("\n");
}

function formatLeadListHtml_(leads) {
  if (!leads.length) return "<p>None</p>";
  return `<table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:760px">${leads
    .map((lead) => `<tr><td>${safe_(lead.full_name)}</td><td><a href="tel:${safe_(lead.phone)}">${safe_(lead.phone)}</a></td><td>${safe_(lead.email)}</td><td>${safe_(lead.status)}</td></tr>`)
    .join("")}</table>`;
}

function readObjects_(name) {
  const sheet = getSheet_(name);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1).filter((row) => row.some(Boolean)).map((row) => rowToObject_(headers, row));
}

function appendObject_(name, object) {
  ensureSheet_(name);
  const sheet = getSheet_(name);
  const headers = getSheetHeaders_(sheet);
  sheet.appendRow(headers.map((header) => cellValue_(object[header])));
}

function updateLeadFields_(leadId, fields) {
  const row = findRowByValue_("Leads", "lead_id", leadId);
  if (!row) return false;
  updateRowObject_("Leads", row, fields);
  return true;
}

function updateRowObject_(name, row, object) {
  ensureSheet_(name);
  const sheet = getSheet_(name);
  const headers = getSheetHeaders_(sheet);
  headers.forEach((header, index) => {
    if (Object.prototype.hasOwnProperty.call(object, header)) {
      sheet.getRange(row, index + 1).setValue(cellValue_(object[header]));
    }
  });
}

function findRowByValue_(name, headerName, value) {
  if (!value) return 0;
  const sheet = getSheet_(name);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return 0;
  const column = values[0].indexOf(headerName);
  if (column === -1) return 0;
  for (let i = 1; i < values.length; i += 1) {
    if (String(values[i][column]) === String(value)) return i + 1;
  }
  return 0;
}

function rowToObject_(headers, row) {
  return headers.reduce((object, header, index) => {
    object[header] = row[index];
    return object;
  }, {});
}

function ensureSheet_(name) {
  const sheet = getSheet_(name);
  const configuredHeaders = SHEET_CONFIG[name];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(configuredHeaders);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, configuredHeaders.length).setFontWeight("bold");
    sheet.autoResizeColumns(1, configuredHeaders.length);
    return;
  }

  const existingHeaders = getSheetHeaders_(sheet);
  const missingHeaders = configuredHeaders.filter((header) => existingHeaders.indexOf(header) === -1);
  missingHeaders.forEach((header, index) => {
    sheet.getRange(1, existingHeaders.length + index + 1).setValue(header);
  });

  const finalHeaders = getSheetHeaders_(sheet);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, finalHeaders.length).setFontWeight("bold");
  sheet.autoResizeColumns(1, finalHeaders.length);
}

function backfillLegacyLeadRows_() {
  const sheet = getSheet_("Leads");
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return;

  const headers = getSheetHeaders_(sheet);
  const leadIdColumn = headers.indexOf("lead_id");
  const statusColumn = headers.indexOf("status");
  const updatedAtColumn = headers.indexOf("updated_at");
  const now = new Date().toISOString();

  for (let rowIndex = 1; rowIndex < values.length; rowIndex += 1) {
    const row = values[rowIndex];
    if (!row.some(Boolean)) continue;

    if (leadIdColumn !== -1 && !row[leadIdColumn]) {
      sheet.getRange(rowIndex + 1, leadIdColumn + 1).setValue(Utilities.getUuid());
    }
    if (statusColumn !== -1 && !row[statusColumn]) {
      sheet.getRange(rowIndex + 1, statusColumn + 1).setValue("unbooked");
    }
    if (updatedAtColumn !== -1 && !row[updatedAtColumn]) {
      sheet.getRange(rowIndex + 1, updatedAtColumn + 1).setValue(now);
    }
  }
}

function getAlertedLeadIds_(alertType) {
  return readObjects_("Alert Log").reduce((lookup, alert) => {
    if (alert.alert_type === alertType && alert.lead_id) {
      lookup[String(alert.lead_id)] = true;
    }
    return lookup;
  }, {});
}

function getSheetHeaders_(sheet) {
  const values = sheet.getDataRange().getValues();
  if (!values.length) return [];
  return values[0].map((header) => String(header || ""));
}

function cellValue_(value) {
  return value === undefined || value === null ? "" : value;
}

function getSheet_(name) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
}

function parsePayload_(event) {
  if (!event || !event.postData || !event.postData.contents) return {};
  try {
    return JSON.parse(event.postData.contents);
  } catch (error) {
    return event.parameter || {};
  }
}

function isAutomationAuthorized_(request) {
  const token = PropertiesService.getScriptProperties().getProperty("AUTOMATION_TOKEN");
  return Boolean(token && request.automation_token === token);
}

function sendEmail_(message) {
  MailApp.sendEmail({
    to: recipients_(),
    subject: message.subject,
    body: message.body,
    htmlBody: message.htmlBody,
    name: "Adopt Chiropractic Funnel",
    replyTo: message.replyTo || DOCTOR_EMAIL,
  });
}

function recipients_() {
  return [DOCTOR_EMAIL, FRONT_DESK_EMAIL].filter(Boolean).join(",");
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function safe_(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[char]));
}
