import { SKED_ALLOWED_ORIGIN } from "./config.js";
import { parseSkedPortalMessage } from "./tracking.js";

export const SKED_USER_STORAGE_KEY = "adopt_funnel_sked_user";

export function buildSkedUserPayload(lead = {}) {
  const { firstName, lastName } = splitFullName(lead.full_name || lead.fullName || "");

  return {
    first_name: firstName,
    last_name: lastName,
    email: lead.email || "",
    phone: lead.phone || "",
    birthday: lead.date_of_birth || lead.dateOfBirth || "",
  };
}

export function saveSkedUser(lead, storage = globalThis.sessionStorage) {
  const user = buildSkedUserPayload(lead);

  try {
    storage?.setItem(SKED_USER_STORAGE_KEY, JSON.stringify(user));
  } catch (error) {
    // Prefill is a convenience; failing to store it should not block scheduling.
  }

  return user;
}

export function loadSkedUser(storage = globalThis.sessionStorage) {
  try {
    const saved = storage?.getItem(SKED_USER_STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch (error) {
    return null;
  }
}

export function handleSkedUserRequest(event, options = {}) {
  const allowedOrigin = options.allowedOrigin || SKED_ALLOWED_ORIGIN;
  const message = parseSkedPortalMessage(event, allowedOrigin);

  if (!message || message.actionType !== "get-user") {
    return false;
  }

  const user = loadSkedUser(options.storage || globalThis.sessionStorage);

  if (!user || !event.source || typeof event.source.postMessage !== "function") {
    return false;
  }

  event.source.postMessage(JSON.stringify(user), allowedOrigin);
  return true;
}

function splitFullName(fullName) {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);

  return {
    firstName: parts.shift() || "",
    lastName: parts.join(" "),
  };
}
