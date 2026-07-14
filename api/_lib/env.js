export const DEFAULT_SHEET_WEBHOOK_URL =
  "https://script.google.com/a/macros/1322legacystrategies.com/s/AKfycbxh031rm-IJxJIInts69nEzgsDsuKrLgaSJvq_J0aOYH8YxbPVz00Pun8Ziy0mC-7a5sw/exec";

export const DEFAULT_DOCTOR_EMAIL = "etxchiro@gmail.com";
export const DEFAULT_ADMIN_REDIRECT_URL = "https://new.chiropractorinlongview.com/admin";

export function getEnv(overrides = {}) {
  return {
    ...process.env,
    ...overrides,
  };
}

export function getSheetWebhookUrl(env = process.env) {
  return env.SHEET_WEBHOOK_URL || env.FORM_ENDPOINT || DEFAULT_SHEET_WEBHOOK_URL;
}

export function getAllowedAdminEmails(env = process.env) {
  const value = env.ADMIN_ALLOWED_EMAILS || env.DOCTOR_EMAIL || DEFAULT_DOCTOR_EMAIL;
  return value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function getAdminRedirectUrl(env = process.env) {
  return env.ADMIN_REDIRECT_URL || DEFAULT_ADMIN_REDIRECT_URL;
}

export function hasSupabaseAdminConfig(env = process.env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

export function hasSupabasePublicConfig(env = process.env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
}
