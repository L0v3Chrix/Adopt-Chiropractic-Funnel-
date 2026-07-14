import { PUBLIC_SKED_EMBED_URL } from "./config.js";
import { loadLeadContext, sendAppointmentConfirmation } from "./lead-context.js";
import { handleSkedUserRequest } from "./sked-prefill.js";
import { buildMetaEventId, handleSkedPortalMessage, parseSkedPortalMessage } from "./tracking.js";

const iframe = document.querySelector("[data-sked-portal]");
const status = document.querySelector("[data-booking-status]");
const openCalendarLink = document.querySelector("[data-sked-open-public]");

if (iframe) {
  iframe.setAttribute("src", PUBLIC_SKED_EMBED_URL);
}

if (openCalendarLink) {
  openCalendarLink.setAttribute("href", PUBLIC_SKED_EMBED_URL);
}

window.addEventListener("message", (event) => {
  if (handleSkedUserRequest(event)) {
    return;
  }

  const message = parseSkedPortalMessage(event);
  const leadContext = loadLeadContext();
  if (message?.actionType === "confirm") {
    sendAppointmentConfirmation(leadContext, message.payload).catch(() => {});
  }

  const result = handleSkedPortalMessage(event, {
    metaEventId: leadContext?.lead_id ? buildMetaEventId("Schedule", leadContext.lead_id) : undefined,
  });

  if (result.confirmed && status) {
    status.textContent = "Appointment confirmed. Taking you to the confirmation page now.";
    status.hidden = false;
  }
});
