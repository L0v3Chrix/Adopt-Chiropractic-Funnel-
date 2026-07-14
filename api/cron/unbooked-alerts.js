import { handleSheetCronAction } from "../_lib/cron.js";

export async function handleUnbookedAlertsCronRequest(req, res, options = {}) {
  return handleSheetCronAction(req, res, "process_unbooked_alerts", options);
}

export default async function handler(req, res) {
  return handleUnbookedAlertsCronRequest(req, res);
}
