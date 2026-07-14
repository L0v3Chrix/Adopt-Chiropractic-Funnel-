import {
  handleSheetCronAction,
  hasForceParam,
  isAuthorizedCronRequest,
  isCentralReportHour,
} from "../_lib/cron.js";
import { methodNotAllowed, sendJson } from "../_lib/http.js";

export async function handleDailyReportCronRequest(req, res, options = {}) {
  if (req.method !== "GET") return methodNotAllowed(res, "GET");

  const env = options.env || process.env;
  if (!isAuthorizedCronRequest(req, env)) {
    return sendJson(res, 401, { ok: false, error: "unauthorized_cron" });
  }

  const now = options.now || (() => new Date());
  if (!hasForceParam(req) && !isCentralReportHour(now())) {
    return sendJson(res, 200, { ok: true, skipped: true, reason: "outside_report_window" });
  }

  return handleSheetCronAction(req, res, "send_daily_report", options);
}

export default async function handler(req, res) {
  return handleDailyReportCronRequest(req, res);
}
