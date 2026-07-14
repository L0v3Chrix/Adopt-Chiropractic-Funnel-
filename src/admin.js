import { ADMIN_SKED_EMBED_URL, SKED_ALLOWED_ORIGIN } from "./config.js";
import { buildSkedUserPayload } from "./sked-prefill.js";
import { parseSkedPortalMessage } from "./tracking.js";

const TOKEN_KEY = "adopt_admin_access_token";
const LOGIN_LINK_REQUESTED_AT_KEY = "adopt_admin_login_link_requested_at";
const LOGIN_LINK_COOLDOWN_SECONDS = 60;
const MOBILE_WORK_PANEL_QUERY = "(max-width: 760px)";
const FOLLOW_UP_CADENCE_HOURS = [24, 72, 48];
const BURIED_STATUSES = new Set(["unresponsive"]);
const NON_CALLABLE_STATUSES = new Set(["booked", "not_interested", "bad_contact", "unresponsive"]);
const STATUS_LABELS = {
  unbooked: "Unbooked",
  needs_follow_up: "Needs follow-up",
  follow_up_needed: "Needs follow-up",
  booked: "Booked",
  not_interested: "Not interested",
  bad_contact: "Bad contact",
  unresponsive: "Unresponsive",
};

const state = {
  config: null,
  token: "",
  leads: [],
  selectedLead: null,
};

const loginForm = document.querySelector("[data-admin-login]");
const loginMessage = document.querySelector("[data-login-message]");
const logoutButton = document.querySelector("[data-logout]");
const app = document.querySelector("[data-admin-app]");
const leadList = document.querySelector("[data-lead-list]");
const leadDetail = document.querySelector("[data-lead-detail]");
const leadWorkPanel = document.querySelector("[data-lead-work-panel]");
const statusFilter = document.querySelector("[data-status-filter]");
const skedFrame = document.querySelector("[data-sked-admin-portal]");
const skedOpenLink = document.querySelector("[data-sked-admin-open]");
const bookingMessage = document.querySelector("[data-booking-message]");

init();

async function init() {
  setAdminState("login");
  if (skedOpenLink) {
    skedOpenLink.href = ADMIN_SKED_EMBED_URL;
  }

  state.config = await fetchJson("/api/admin/config");
  state.token = parseAccessTokenFromHash() || localStorage.getItem(TOKEN_KEY) || "";

  if (state.token) {
    localStorage.setItem(TOKEN_KEY, state.token);
    const loaded = await loadLeads();
    if (loaded) showApp();
  } else {
    showLogin();
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = normalizeLoginEmail(new FormData(loginForm).get("email"));
  const cooldownRemainingSeconds = getLoginLinkCooldownRemainingSeconds(email);

  if (cooldownRemainingSeconds > 0) {
    showLoginMessage(buildLoginLinkReuseMessage(cooldownRemainingSeconds));
    return;
  }

  if (!state.config?.configured) {
    showLoginMessage("Supabase login is not configured yet.");
    return;
  }

  const response = await fetch("/api/admin/login-link", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
    }),
  });
  const result = await safeJson(response);

  if (response.ok && result.ok) {
    rememberLoginLinkRequest(email);
    showLoginMessage(result.reused ? buildLoginLinkReuseMessage(result.retry_after_seconds) : "Check your inbox for the secure login link.");
  } else if (response.status === 429 || result.error === "login_link_rate_limited") {
    showLoginMessage("Too many login links requested. Please wait a few minutes, then try again.");
  } else {
    showLoginMessage("Could not send login link.");
  }
});

logoutButton.addEventListener("click", () => {
  localStorage.removeItem(TOKEN_KEY);
  state.token = "";
  state.leads = [];
  state.selectedLead = null;
  showLogin();
  showLoginMessage("");
});

statusFilter.addEventListener("change", loadLeads);

window.addEventListener("message", async (event) => {
  const message = parseSkedPortalMessage(event, SKED_ALLOWED_ORIGIN);
  if (!message || !state.selectedLead) return;

  if (message.actionType === "get-user") {
    event.source?.postMessage(JSON.stringify(buildSkedUserPayload(state.selectedLead)), SKED_ALLOWED_ORIGIN);
    return;
  }

  if (message.actionType === "confirm") {
    const result = await authFetch("/api/appointments/confirm", {
      method: "POST",
      body: JSON.stringify({
        lead_id: state.selectedLead.id,
        sked_payload: message.payload || {},
      }),
    });

    bookingMessage.textContent = result.ok ? "Appointment recorded." : "Appointment booked in SKED, but status sync failed.";
    await loadLeads();
  }
});

async function loadLeads(options = {}) {
  const preserveSelection = options.preserveSelection !== false;
  const status = statusFilter.value || "all";
  const result = await authFetch(`/api/admin/leads?status=${encodeURIComponent(status)}`);
  if (!result.ok) return false;

  state.leads = sortLeadQueue(result.leads || []);
  renderLeadList();

  if (preserveSelection && state.selectedLead) {
    state.selectedLead = state.leads.find((lead) => lead.id === state.selectedLead.id) || state.selectedLead;
    renderLeadDetail();
  }

  return true;
}

function renderLeadList() {
  leadList.innerHTML = "";

  if (!state.leads.length) {
    leadList.innerHTML = '<div class="empty-state">No leads in this queue.</div>';
    return;
  }

  state.leads.forEach((lead) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = buildLeadRowClassName(lead);
    button.innerHTML = `
      <span>
        <strong>${escapeHtml(lead.full_name || "Unknown")}</strong>
        <small class="lead-row-meta">
          <span>${escapeHtml(lead.phone || "")} · ${formatDate(lead.submitted_at)}</span>
          <span class="attempt-pill">${formatAttemptCount(lead)}</span>
        </small>
      </span>
      <em>${escapeHtml(STATUS_LABELS[lead.status] || lead.status || "Unbooked")}</em>
    `;
    button.addEventListener("click", () => selectLead(lead));
    leadList.appendChild(button);
  });
}

function selectLead(lead) {
  state.selectedLead = lead;
  bookingMessage.textContent = "";
  skedFrame.src = ADMIN_SKED_EMBED_URL;
  renderLeadList();
  renderLeadDetail();
  showMobileWorkPanel();
}

function renderLeadDetail() {
  const lead = state.selectedLead;
  if (!lead) return;

  leadDetail.innerHTML = `
    <header class="detail-header">
      <div>
        <p class="admin-kicker">Lead</p>
        <h2>${escapeHtml(lead.full_name || "Unknown")}</h2>
      </div>
      <div class="detail-status-stack">
        <span class="status-pill">${escapeHtml(STATUS_LABELS[lead.status] || lead.status || "Unbooked")}</span>
        <span class="attempt-pill">${formatAttemptCount(lead)}</span>
      </div>
    </header>
    <nav class="mobile-lead-actions" aria-label="Selected lead actions">
      <button type="button" data-mobile-back-to-queue>Back</button>
      <a class="call-button" href="tel:${escapeHtml(lead.phone || "")}">Call lead</a>
      <button type="button" data-mobile-book-jump>Book</button>
    </nav>
    <dl class="lead-facts">
      <div><dt>Phone</dt><dd><a href="tel:${escapeHtml(lead.phone || "")}">${escapeHtml(lead.phone || "")}</a></dd></div>
      <div><dt>Email</dt><dd><a href="mailto:${escapeHtml(lead.email || "")}">${escapeHtml(lead.email || "")}</a></dd></div>
      <div><dt>Symptoms</dt><dd>${escapeHtml(lead.symptoms || "")}</dd></div>
      <div><dt>Duration</dt><dd>${escapeHtml(lead.symptom_duration || "")}</dd></div>
      <div><dt>Submitted</dt><dd>${formatDate(lead.submitted_at)}</dd></div>
      <div><dt>Source</dt><dd>${escapeHtml([lead.utm_source, lead.utm_campaign].filter(Boolean).join(" / ") || "Direct")}</dd></div>
    </dl>
    <form class="call-form" data-call-form>
      <label>
        <span>Call outcome</span>
        <select name="outcome">
          <option value="no_answer">No answer</option>
          <option value="voicemail">Voicemail</option>
          <option value="reached">Reached</option>
          <option value="booked">Booked</option>
          <option value="follow_up_needed">Follow-up needed</option>
          <option value="not_interested">Not interested</option>
          <option value="bad_number">Bad number</option>
        </select>
      </label>
      <label>
        <span>Next follow-up</span>
        <input type="datetime-local" name="next_follow_up_at" value="${escapeHtml(buildDefaultNextFollowUpValue(lead))}">
      </label>
      <label class="notes-field">
        <span>Notes</span>
        <textarea name="notes" rows="4" placeholder="Call notes"></textarea>
      </label>
      <div class="detail-actions">
        <a class="call-button" href="tel:${escapeHtml(lead.phone || "")}">Call lead</a>
        <button type="submit">Log call</button>
      </div>
    </form>
  `;

  leadDetail.querySelector("[data-call-form]").addEventListener("submit", submitCallAttempt);
  leadDetail.querySelector("[data-mobile-back-to-queue]")?.addEventListener("click", showMobileQueue);
  leadDetail.querySelector("[data-mobile-book-jump]")?.addEventListener("click", scrollToBookingPanel);
}

async function submitCallAttempt(event) {
  event.preventDefault();
  const previousLeadId = state.selectedLead?.id;
  if (!previousLeadId) return;

  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const previousQueueIds = getCallableQueue().map((lead) => lead.id);
  if (submitButton) submitButton.disabled = true;

  const formData = new FormData(event.currentTarget);
  const result = await authFetch(`/api/admin/leads/${encodeURIComponent(previousLeadId)}/call-attempt`, {
    method: "POST",
    body: JSON.stringify({
      outcome: formData.get("outcome"),
      notes: formData.get("notes"),
      next_follow_up_at: formData.get("next_follow_up_at") || null,
    }),
  });

  if (!result.ok) {
    if (submitButton) submitButton.disabled = false;
    bookingMessage.textContent = "Could not log call.";
    return;
  }

  bookingMessage.textContent = "Call logged.";
  await loadLeads({ preserveSelection: false });
  selectNextLeadAfter(previousLeadId, previousQueueIds);
}

function sortLeadQueue(leads = []) {
  return [...leads].sort((a, b) => {
    const aBuried = BURIED_STATUSES.has(a.status) ? 1 : 0;
    const bBuried = BURIED_STATUSES.has(b.status) ? 1 : 0;
    if (aBuried !== bBuried) return aBuried - bBuried;

    return getTimestamp(b.submitted_at) - getTimestamp(a.submitted_at);
  });
}

function getCallableQueue(leads = state.leads) {
  return sortLeadQueue(leads).filter((lead) => !NON_CALLABLE_STATUSES.has(lead.status));
}

function selectNextLeadAfter(previousLeadId, previousQueueIds = []) {
  const queue = getCallableQueue();
  if (!queue.length) {
    state.selectedLead = null;
    renderLeadList();
    leadDetail.innerHTML = '<div class="empty-state">No active leads in this queue.</div>';
    showMobileQueue({ scroll: false });
    return;
  }

  const previousIndex = previousQueueIds.indexOf(previousLeadId);
  const nextOldIds = previousIndex >= 0 ? previousQueueIds.slice(previousIndex + 1) : [];
  const nextFromOldQueue = nextOldIds.map((id) => queue.find((lead) => lead.id === id)).find(Boolean);
  selectLead(nextFromOldQueue || queue[0]);
}

function buildLeadRowClassName(lead) {
  const classes = ["lead-row"];
  if (lead.id === state.selectedLead?.id) classes.push("is-active");
  if (BURIED_STATUSES.has(lead.status)) classes.push("is-buried");
  return classes.join(" ");
}

function buildDefaultNextFollowUpValue(lead = {}, now = new Date()) {
  if (NON_CALLABLE_STATUSES.has(lead.status)) return "";

  const existing = lead.next_follow_up_at ? new Date(lead.next_follow_up_at) : null;
  if (existing && Number.isFinite(existing.getTime()) && existing > now) {
    return toDatetimeLocalInputValue(existing);
  }

  const attemptIndex = Math.min(Number(lead.contact_attempt_count || 0), FOLLOW_UP_CADENCE_HOURS.length - 1);
  const next = new Date(now.getTime() + FOLLOW_UP_CADENCE_HOURS[attemptIndex] * 60 * 60 * 1000);
  return toDatetimeLocalInputValue(next);
}

function toDatetimeLocalInputValue(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    "-",
    pad(date.getMonth() + 1),
    "-",
    pad(date.getDate()),
    "T",
    pad(date.getHours()),
    ":",
    pad(date.getMinutes()),
  ].join("");
}

function formatAttemptCount(lead = {}) {
  const count = Math.min(Number(lead.contact_attempt_count || 0), 3);
  return `${count}/3`;
}

function getTimestamp(value) {
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

async function authFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${state.token}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  if (response.status === 401 || response.status === 403) {
    handleExpiredSession();
    return { ok: false, error: "session_expired" };
  }

  try {
    return await response.json();
  } catch (error) {
    return { ok: false };
  }
}

async function fetchJson(url) {
  const response = await fetch(url);
  return response.json();
}

async function safeJson(response) {
  try {
    return await response.json();
  } catch (error) {
    return { ok: false };
  }
}

function parseAccessTokenFromHash() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const token = params.get("access_token");
  if (token) {
    history.replaceState(null, "", window.location.pathname);
  }
  return token;
}

function showLogin() {
  setAdminState("login");
  delete document.body.dataset.mobilePanel;
  loginForm.hidden = false;
  logoutButton.hidden = true;
  app.hidden = true;
}

function showApp() {
  setAdminState("app");
  showMobileQueue({ scroll: false });
  loginForm.hidden = true;
  logoutButton.hidden = false;
  app.hidden = false;
}

function setAdminState(stateName) {
  document.body.dataset.adminState = stateName;
}

function isMobileWorkPanel() {
  return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_WORK_PANEL_QUERY).matches;
}

function showMobileWorkPanel() {
  if (!isMobileWorkPanel()) return;

  document.body.dataset.mobilePanel = "work";
  requestAnimationFrame(() => {
    leadWorkPanel?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function showMobileQueue(options = {}) {
  document.body.dataset.mobilePanel = "queue";

  if (options.scroll === false || !isMobileWorkPanel()) return;

  requestAnimationFrame(() => {
    leadList?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function scrollToBookingPanel() {
  if (!isMobileWorkPanel()) return;

  requestAnimationFrame(() => {
    document.querySelector(".sked-desk")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function showLoginMessage(text) {
  loginMessage.textContent = text;
}

function rememberLoginLinkRequest(email) {
  localStorage.setItem(
    LOGIN_LINK_REQUESTED_AT_KEY,
    JSON.stringify({
      email: normalizeLoginEmail(email),
      requestedAt: Date.now(),
    })
  );
}

function getLoginLinkCooldownRemainingSeconds(email) {
  const lastRequest = getLastLoginLinkRequest();
  if (!lastRequest || lastRequest.email !== normalizeLoginEmail(email)) return 0;

  const elapsedSeconds = Math.floor((Date.now() - lastRequest.requestedAt) / 1000);
  return Math.max(0, LOGIN_LINK_COOLDOWN_SECONDS - elapsedSeconds);
}

function getLastLoginLinkRequest() {
  const value = localStorage.getItem(LOGIN_LINK_REQUESTED_AT_KEY);
  if (!value) return null;

  try {
    const parsed = JSON.parse(value);
    const requestedAt = Number(parsed.requestedAt);
    if (!Number.isFinite(requestedAt) || requestedAt <= 0) return null;
    return {
      email: normalizeLoginEmail(parsed.email),
      requestedAt,
    };
  } catch (error) {
    const requestedAt = Number(value);
    return Number.isFinite(requestedAt) && requestedAt > 0 ? { email: "", requestedAt } : null;
  }
}

function buildLoginLinkReuseMessage(seconds = 0) {
  const waitText = seconds > 0 ? ` You can request another in ${seconds} seconds.` : "";
  return `A secure login link was just sent. Please use the newest email link.${waitText}`;
}

function normalizeLoginEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function handleExpiredSession() {
  localStorage.removeItem(TOKEN_KEY);
  state.token = "";
  state.leads = [];
  state.selectedLead = null;
  showLogin();
  showLoginMessage("Your session expired. Please request a new login link.");
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}
