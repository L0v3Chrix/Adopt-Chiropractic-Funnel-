import { APPOINTMENT_STORAGE_KEY, trackThankYouPage } from "./tracking.js";

const details = document.querySelector("[data-appointment-details]");

trackThankYouPage();

try {
  const appointment = JSON.parse(sessionStorage.getItem(APPOINTMENT_STORAGE_KEY) || "null");
  const appointmentDate = appointment?.date || appointment?.systemDate;

  if (details && appointmentDate) {
    details.textContent = appointmentDate;
    details.hidden = false;
  }
} catch (error) {
  if (details) {
    details.hidden = true;
  }
}
