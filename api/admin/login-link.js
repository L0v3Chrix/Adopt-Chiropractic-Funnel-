import { getAdminRedirectUrl, getAllowedAdminEmails, hasSupabasePublicConfig } from "../_lib/env.js";
import { methodNotAllowed, readJsonBody, sendJson } from "../_lib/http.js";

const DEFAULT_LOGIN_LINK_COOLDOWN_SECONDS = 60;
const MAX_CACHED_LOGIN_LINK_REQUESTS = 100;
const recentLoginLinkRequests = new Map();

export async function handleAdminLoginLinkRequest(req, res, options = {}) {
  if (req.method !== "POST") {
    return methodNotAllowed(res);
  }

  const env = options.env || process.env;
  const body = await readJsonBody(req);
  const email = normalizeEmail(body.email);

  if (!email || !getAllowedAdminEmails(env).includes(email)) {
    return sendJson(res, 200, { ok: true });
  }

  if (!hasSupabasePublicConfig(env)) {
    return sendJson(res, 503, { ok: false, error: "missing_supabase_auth_config" });
  }

  const nowMs = getNowMs(options.now);
  const cooldownMs = getLoginLinkCooldownMs(env);
  const recentRequest = recentLoginLinkRequests.get(email);

  if (cooldownMs > 0 && recentRequest && recentRequest.expiresAtMs > nowMs) {
    return sendJson(res, 200, {
      ok: true,
      reused: true,
      retry_after_seconds: Math.ceil((recentRequest.expiresAtMs - nowMs) / 1000),
    });
  }

  const fetcher = options.fetcher || fetch;
  const otpUrl = new URL(`${env.SUPABASE_URL}/auth/v1/otp`);
  otpUrl.search = new URLSearchParams({
    redirect_to: getAdminRedirectUrl(env),
  }).toString();

  const response = await fetcher(otpUrl.toString(), {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      create_user: false,
    }),
  });

  if (!response.ok) {
    const errorBody = await readResponseJson(response);
    if (response.status === 429 || errorBody?.error_code === "over_email_send_rate_limit") {
      return sendJson(res, 429, { ok: false, error: "login_link_rate_limited" });
    }

    return sendJson(res, 502, { ok: false, error: "login_link_failed" });
  }

  rememberLoginLinkRequest(email, nowMs, cooldownMs);
  return sendJson(res, 200, { ok: true });
}

export default function handler(req, res) {
  return handleAdminLoginLinkRequest(req, res);
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function getNowMs(now = Date.now) {
  const value = typeof now === "function" ? now() : now;
  return value instanceof Date ? value.getTime() : Number(value);
}

function getLoginLinkCooldownMs(env = process.env) {
  const value = Number(env.ADMIN_LOGIN_LINK_COOLDOWN_SECONDS || DEFAULT_LOGIN_LINK_COOLDOWN_SECONDS);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_LOGIN_LINK_COOLDOWN_SECONDS * 1000;
  return value * 1000;
}

function rememberLoginLinkRequest(email, nowMs, cooldownMs) {
  if (cooldownMs <= 0) return;

  recentLoginLinkRequests.set(email, {
    expiresAtMs: nowMs + cooldownMs,
  });

  if (recentLoginLinkRequests.size <= MAX_CACHED_LOGIN_LINK_REQUESTS) return;

  for (const [cachedEmail, request] of recentLoginLinkRequests) {
    if (request.expiresAtMs <= nowMs || recentLoginLinkRequests.size > MAX_CACHED_LOGIN_LINK_REQUESTS) {
      recentLoginLinkRequests.delete(cachedEmail);
    }
  }
}

async function readResponseJson(response) {
  try {
    const text = await response.text?.();
    return text ? JSON.parse(text) : null;
  } catch (error) {
    return null;
  }
}
