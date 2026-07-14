const DEFAULT_SKED_PORTAL_URL = "https://portal.sked.life/new-patient?key=42d27fc1a5e2abc5f9974882521f5ac8a6fb6b4a4b66d5879952a87f23cc56cf";

export const FORM_ENDPOINT = "/api/leads";
export const BOOKING_URL = "/booking";
export const SCHEDULING_URL = BOOKING_URL;
export const PUBLIC_SKED_EMBED_URL = DEFAULT_SKED_PORTAL_URL;
export const ADMIN_SKED_EMBED_URL = DEFAULT_SKED_PORTAL_URL;
export const SKED_EMBED_URL = PUBLIC_SKED_EMBED_URL;
export const SKED_ALLOWED_ORIGIN = new URL(PUBLIC_SKED_EMBED_URL).origin;
export const APPOINTMENT_CONFIRMATION_URL = "/thank-you";
