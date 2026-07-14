import { APPOINTMENT_CONFIRMATION_URL, SKED_ALLOWED_ORIGIN } from "./config.js";

export const META_PIXEL_ID = "1530994548821973";
export const APPOINTMENT_STORAGE_KEY = "adopt_funnel_last_appointment";
export const THANK_YOU_TRACKING_KEY = "adopt_funnel_thank_you_tracked";

export function buildMetaEventId(eventName, id) {
  const prefix = String(eventName || "").trim().toLowerCase();
  const normalizedId = String(id || "").trim();
  return normalizedId ? `${prefix}:${normalizedId}` : "";
}

export function trackMetaEvent(eventName, parameters = {}, fbq = globalThis.fbq, eventOptions) {
  if (typeof fbq !== "function") {
    return false;
  }

  const eventParameters =
    eventName === "Lead" && !parameters.currency ? { ...parameters, currency: "USD" } : parameters;

  if (eventOptions && Object.keys(eventOptions).length > 0) {
    fbq("track", eventName, eventParameters, eventOptions);
  } else {
    fbq("track", eventName, eventParameters);
  }
  return true;
}

export function trackMetaCustomEvent(eventName, parameters = {}, fbq = globalThis.fbq) {
  if (typeof fbq !== "function") {
    return false;
  }

  fbq("trackCustom", eventName, parameters);
  return true;
}

export function trackThankYouPage(options = {}) {
  const storage = options.storage || globalThis.sessionStorage;

  try {
    if (storage?.getItem(THANK_YOU_TRACKING_KEY) === "1") {
      return false;
    }
  } catch (error) {
    // If storage is blocked, still allow the conversion event to fire.
  }

  const didTrack = trackMetaEvent("Schedule", {}, options.fbq);

  if (didTrack) {
    trackMetaCustomEvent("ThankYouPage", {}, options.fbq);
  }

  if (!didTrack) {
    return false;
  }

  try {
    storage?.setItem(THANK_YOU_TRACKING_KEY, "1");
  } catch (error) {
    // Tracking should not fail the confirmation page if browser storage is unavailable.
  }

  return true;
}

export function parseSkedPortalMessage(event, allowedOrigin = SKED_ALLOWED_ORIGIN) {
  if (!event || !event.data) {
    return null;
  }

  if (event.origin && allowedOrigin && event.origin !== allowedOrigin) {
    return null;
  }

  if (typeof event.data === "object") {
    return event.data;
  }

  try {
    const parsed = JSON.parse(event.data);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (error) {
    return null;
  }
}

export function handleSkedPortalMessage(event, options = {}) {
  const message = parseSkedPortalMessage(event, options.allowedOrigin);

  if (!message) {
    return { handled: false, confirmed: false };
  }

  if (message.actionType === "confirm") {
    const payload = message.payload || {};
    const redirectUrl = options.confirmationUrl || APPOINTMENT_CONFIRMATION_URL;

    persistAppointment(payload, options.storage || globalThis.sessionStorage);
    trackMetaEvent(
      "Schedule",
      {
        content_name: "Adopt Chiropractic New Patient Appointment",
        status: "confirmed",
      },
      options.fbq,
      options.metaEventId ? { eventID: options.metaEventId } : undefined
    );

    scheduleRedirect(redirectUrl, options);

    return {
      handled: true,
      confirmed: true,
      payload,
      redirectUrl,
    };
  }

  if (message.url) {
    scheduleRedirect(message.url, options);
    return {
      handled: true,
      confirmed: false,
      redirectUrl: message.url,
    };
  }

  return { handled: false, confirmed: false };
}

function persistAppointment(payload, storage) {
  try {
    storage?.setItem(APPOINTMENT_STORAGE_KEY, JSON.stringify(payload));
  } catch (error) {
    // Tracking should not fail the booking flow if browser storage is unavailable.
  }
}

function scheduleRedirect(url, options) {
  const location = options.location || globalThis.location;
  const setTimeout = options.setTimeout || globalThis.setTimeout;
  const delay = options.redirectDelay ?? 450;

  if (!url || !location || typeof setTimeout !== "function") {
    return;
  }

  setTimeout(() => {
    location.href = url;
  }, delay);
}
