export const REQUIRED_FIELDS = [
  "claimant",
  "symptomDuration",
  "fullName",
  "phone",
  "email",
  "dateOfBirth",
];

export const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "gbraid",
  "wbraid",
  "fbclid",
  "msclkid",
];

export function getMissingRequiredFields(values) {
  const missing = REQUIRED_FIELDS.filter((field) => !String(values[field] || "").trim());

  if (!Array.isArray(values.symptoms) || values.symptoms.length === 0) {
    missing.splice(1, 0, "symptoms");
  }

  if (String(values.phone || "").trim() && !isValidTenDigitPhone(values.phone) && !missing.includes("phone")) {
    missing.push("phone");
  }

  return missing;
}

export function normalizePhoneDigits(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  const nationalDigits = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return nationalDigits.slice(0, 10);
}

export function isValidTenDigitPhone(phone) {
  const rawDigits = String(phone || "").replace(/\D/g, "");
  const hasAllowedLength = rawDigits.length === 10 || (rawDigits.length === 11 && rawDigits.startsWith("1"));
  return hasAllowedLength && /^[2-9]\d{2}[2-9]\d{6}$/.test(normalizePhoneDigits(phone));
}

export function getNextStep(currentStep, values) {
  if (currentStep === 0 && values.claimant) return 1;
  if (currentStep === 1 && Array.isArray(values.symptoms) && values.symptoms.length > 0) return 2;
  if (currentStep === 2 && values.symptomDuration) return 3;
  return currentStep;
}

export function collectUtmParams(url) {
  const parsed = new URL(url);
  return ATTRIBUTION_KEYS.reduce((params, key) => {
    const value = parsed.searchParams.get(key);
    if (value) params[key] = value;
    return params;
  }, {});
}

export function buildLeadPayload(values, attribution = {}, timestamp = new Date().toISOString()) {
  const payload = {
    submitted_at: timestamp,
    offer: "47 Voucher",
    page: "new_patient",
    claimant: values.claimant,
    symptoms: Array.isArray(values.symptoms) ? values.symptoms.join("; ") : "",
    symptom_duration: values.symptomDuration,
    full_name: values.fullName,
    phone: normalizePhoneDigits(values.phone),
    email: values.email,
    date_of_birth: values.dateOfBirth,
  };

  return Object.entries(attribution).reduce(
    (merged, [key, value]) => {
      merged[key] = value;
      return merged;
    },
    { ...payload }
  );
}

export async function submitLead(payload, endpoint, fetcher = fetch) {
  if (!endpoint) {
    const existing = JSON.parse(globalThis.localStorage?.getItem("adopt_funnel_leads") || "[]");
    existing.push(payload);
    globalThis.localStorage?.setItem("adopt_funnel_leads", JSON.stringify(existing));
    return { ok: true, mode: "local" };
  }

  if (endpoint.includes("script.google.com/") && endpoint.includes("/macros/")) {
    await fetcher(endpoint, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    });

    return { ok: true, mode: "google-apps-script" };
  }

  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Lead submission failed with ${response.status}`);
  }

  let data = {};
  try {
    data = typeof response.json === "function" ? await response.json() : {};
  } catch (error) {
    data = {};
  }

  return { ok: true, mode: "remote", ...data };
}
