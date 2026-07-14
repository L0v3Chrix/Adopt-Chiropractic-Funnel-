import { methodNotAllowed, sendJson } from "./http.js";
import { postSheetAction } from "./sheets.js";

export function getHeader(req, name) {
  if (!req.headers) return "";
  if (typeof req.headers.get === "function") return req.headers.get(name) || "";
  return req.headers[name.toLowerCase()] || req.headers[name] || "";
}

export function isAuthorizedCronRequest(req, env = process.env) {
  return Boolean(env.CRON_SECRET && getHeader(req, "authorization") === `Bearer ${env.CRON_SECRET}`);
}

export function isCentralReportHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value || -1);
  return hour === 17;
}

export function hasForceParam(req) {
  const rawUrl = req.url || "";
  const url = new URL(rawUrl, "https://new.chiropractorinlongview.com");
  return url.searchParams.get("force") === "1";
}

export async function handleSheetCronAction(req, res, action, options = {}) {
  if (req.method !== "GET") return methodNotAllowed(res, "GET");

  const env = options.env || process.env;
  if (!isAuthorizedCronRequest(req, env)) {
    return sendJson(res, 401, { ok: false, error: "unauthorized_cron" });
  }

  if (!env.SHEET_AUTOMATION_TOKEN) {
    return sendJson(res, 500, { ok: false, error: "missing_sheet_automation_token" });
  }

  const sheet = await postSheetAction(
    action,
    { automation_token: env.SHEET_AUTOMATION_TOKEN },
    { ...options, env }
  );

  return sendJson(res, sheet.ok ? 200 : 502, { ok: sheet.ok, action, sheet });
}
