import { FORM_ENDPOINT, SCHEDULING_URL } from "./config.js";
import {
  buildLeadPayload,
  collectUtmParams,
  getMissingRequiredFields,
  getNextStep,
  normalizePhoneDigits,
  submitLead,
} from "./form-state.js";
import { saveLeadContext } from "./lead-context.js";
import { saveSkedUser } from "./sked-prefill.js";
import { buildMetaEventId, trackMetaEvent } from "./tracking.js";

const state = {
  claimant: "",
  symptoms: [],
  symptomDuration: "",
  fullName: "",
  phone: "",
  email: "",
  dateOfBirth: "",
};

const steps = [...document.querySelectorAll("[data-step]")];
const progress = document.querySelector("[data-progress]");
const message = document.querySelector("[data-message]");
const form = document.querySelector("[data-funnel-form]");
const phoneInput = form.querySelector('input[name="phone"]');
let currentStep = 0;

function showMessage(text, type = "error") {
  message.textContent = text;
  message.dataset.type = type;
  message.hidden = !text;
}

function updateStateFromForm() {
  const formData = new FormData(form);
  state.claimant = formData.get("claimant") || "";
  state.symptoms = formData.getAll("symptoms");
  state.symptomDuration = formData.get("symptomDuration") || "";
  state.fullName = formData.get("fullName") || "";
  state.phone = normalizePhoneDigits(formData.get("phone") || "");
  if (phoneInput) phoneInput.value = state.phone;
  state.email = formData.get("email") || "";
  state.dateOfBirth = formData.get("dateOfBirth") || "";
}

function renderStep() {
  steps.forEach((step, index) => {
    step.hidden = index !== currentStep;
  });
  progress.style.width = `${((currentStep + 1) / steps.length) * 100}%`;
  showMessage("");
}

function requireCurrentStep() {
  updateStateFromForm();
  const next = getNextStep(currentStep, state);
  if (next === currentStep) {
    showMessage("Please answer this question to continue.");
    return false;
  }
  currentStep = next;
  renderStep();
  return true;
}

async function handleSubmit(event) {
  event.preventDefault();
  updateStateFromForm();

  const missing = getMissingRequiredFields(state);
  if (missing.length > 0) {
    currentStep = 3;
    renderStep();
    showMessage("Please enter a valid 10-digit phone number and complete your contact details.");
    return;
  }

  const submitButton = form.querySelector("[data-submit]");
  submitButton.disabled = true;
  submitButton.value = "Sending...";

  try {
    const payload = buildLeadPayload(state, collectUtmParams(window.location.href));
    const result = await submitLead(payload, FORM_ENDPOINT);
    if (result.lead_id) payload.lead_id = result.lead_id;
    saveLeadContext(result);
    saveSkedUser(payload);
    trackMetaEvent(
      "Lead",
      {
        content_name: "Adopt Chiropractic $47 Voucher",
        currency: "USD",
      },
      globalThis.fbq,
      result.lead_id ? { eventID: buildMetaEventId("Lead", result.lead_id) } : undefined
    );
    showMessage("Voucher details saved. Sending you to scheduling now.", "success");
    window.setTimeout(() => {
      window.location.href = SCHEDULING_URL;
    }, 600);
  } catch (error) {
    submitButton.disabled = false;
    submitButton.value = "Claim My Voucher";
    showMessage("Something went wrong. Please check your info and try again.");
  }
}

document.querySelectorAll("[data-next]").forEach((button) => {
  button.addEventListener("click", requireCurrentStep);
});

document.querySelectorAll("[data-back]").forEach((button) => {
  button.addEventListener("click", () => {
    currentStep = Math.max(0, currentStep - 1);
    renderStep();
  });
});

form.addEventListener("submit", handleSubmit);
phoneInput?.addEventListener("input", () => {
  phoneInput.value = normalizePhoneDigits(phoneInput.value);
});
renderStep();
