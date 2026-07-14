export const META_CAPI_DEFAULT_PIXEL_ID = "1530994548821973";
export const META_CAPI_DEFAULT_GRAPH_VERSION = "v25.0";

const SAFE_CUSTOM_DATA_KEYS = new Set(["content_name", "currency", "status"]);

export function buildMetaEventId(eventName, id) {
  const prefix = String(eventName || "").trim().toLowerCase();
  const normalizedId = String(id || "").trim();
  return normalizedId ? `${prefix}:${normalizedId}` : "";
}

export function buildMetaCapiEvent(eventName, options = {}) {
  const now = options.now?.() || new Date();
  const request = options.request || {};
  const event = {
    event_name: eventName,
    event_time: Math.floor(now.getTime() / 1000),
    action_source: "website",
    event_source_url: options.eventSourceUrl || getEventSourceUrl(request),
    user_data: buildUserData(request),
    custom_data: sanitizeCustomData(options.customData),
  };

  if (options.eventId) {
    event.event_id = options.eventId;
  }

  return event;
}

export async function sendMetaCapiEvent(eventName, options = {}) {
  const env = options.env || process.env;
  const accessToken = env.META_CAPI_ACCESS_TOKEN || env.META_ACCESS_TOKEN || "";

  if (!accessToken) {
    return { ok: false, skipped: true, reason: "missing_meta_capi_access_token" };
  }

  const pixelId = env.META_PIXEL_ID || META_CAPI_DEFAULT_PIXEL_ID;
  const graphVersion = env.META_GRAPH_VERSION || META_CAPI_DEFAULT_GRAPH_VERSION;
  const fetcher = options.fetcher || fetch;
  const body = {
    access_token: accessToken,
    data: [
      buildMetaCapiEvent(eventName, {
        ...options,
        now: options.now,
      }),
    ],
  };

  if (env.META_TEST_EVENT_CODE) {
    body.test_event_code = env.META_TEST_EVENT_CODE;
  }

  try {
    const response = await fetcher(`https://graph.facebook.com/${graphVersion}/${pixelId}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await parseMetaResponse(response);

    return {
      ok: response.ok,
      status: response.status,
      data,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: "meta_capi_request_failed",
    };
  }
}

export function getEventSourceUrl(req = {}) {
  const referer = getHeader(req, "referer") || getHeader(req, "referrer");
  if (referer) {
    return referer;
  }

  const host = getHeader(req, "x-forwarded-host") || getHeader(req, "host");
  if (!host) {
    return "";
  }

  const proto = getHeader(req, "x-forwarded-proto") || "https";
  return `${proto}://${host}${req.url || ""}`;
}

function buildUserData(req = {}) {
  const userData = {};
  const forwardedFor = getHeader(req, "x-forwarded-for");
  const ip = forwardedFor.split(",")[0]?.trim() || getHeader(req, "x-real-ip");
  const userAgent = getHeader(req, "user-agent");
  const cookies = parseCookieHeader(getHeader(req, "cookie"));

  if (ip) userData.client_ip_address = ip;
  if (userAgent) userData.client_user_agent = userAgent;
  if (cookies._fbc) userData.fbc = cookies._fbc;
  if (cookies._fbp) userData.fbp = cookies._fbp;

  return userData;
}

function sanitizeCustomData(customData = {}) {
  return Object.entries(customData).reduce((safe, [key, value]) => {
    if (SAFE_CUSTOM_DATA_KEYS.has(key) && value !== undefined && value !== null && value !== "") {
      safe[key] = String(value);
    }
    return safe;
  }, {});
}

function parseCookieHeader(header = "") {
  return String(header)
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((cookies, part) => {
      const index = part.indexOf("=");
      if (index === -1) return cookies;
      const key = part.slice(0, index).trim();
      const value = part.slice(index + 1).trim();
      if (key) cookies[key] = decodeURIComponent(value);
      return cookies;
    }, {});
}

function getHeader(req = {}, name) {
  const headers = req.headers || {};
  const lowerName = String(name).toLowerCase();
  const value = headers[name] || headers[lowerName] || headers[lowerName.replace(/(^|-)([a-z])/g, (_, dash, letter) => `${dash}${letter.toUpperCase()}`)];
  return Array.isArray(value) ? value[0] || "" : String(value || "");
}

async function parseMetaResponse(response) {
  const text = await response.text?.();
  if (!text && typeof response.json === "function") {
    return response.json();
  }
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch (error) {
    return text;
  }
}
