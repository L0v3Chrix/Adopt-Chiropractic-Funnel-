import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLeadPayload,
  collectUtmParams,
  getMissingRequiredFields,
  getNextStep,
  isValidTenDigitPhone,
  normalizePhoneDigits,
  submitLead,
} from "../src/form-state.js";

describe("funnel form state", () => {
  it("requires the final contact fields before submission", () => {
    const missing = getMissingRequiredFields({
      claimant: "Myself",
      symptoms: ["Back pain or discomfort"],
      symptomDuration: "1-4 weeks",
      fullName: "Avery Patient",
      phone: "",
      email: "",
      dateOfBirth: "1988-04-12",
    });

    assert.deepEqual(missing, ["phone", "email"]);
  });

  it("requires a valid ten-digit phone number before submission", () => {
    const baseLead = {
      claimant: "Myself",
      symptoms: ["Back pain or discomfort"],
      symptomDuration: "1-4 weeks",
      fullName: "Avery Patient",
      email: "avery@example.com",
      dateOfBirth: "1988-04-12",
    };

    assert.deepEqual(getMissingRequiredFields({ ...baseLead, phone: "9035550199" }), []);
    assert.deepEqual(getMissingRequiredFields({ ...baseLead, phone: "+1 903-555-0199" }), []);
    assert.deepEqual(getMissingRequiredFields({ ...baseLead, phone: "903555019" }), ["phone"]);
    assert.deepEqual(getMissingRequiredFields({ ...baseLead, phone: "1035550199" }), ["phone"]);
    assert.deepEqual(getMissingRequiredFields({ ...baseLead, phone: "90355501999" }), ["phone"]);
  });

  it("normalizes phone input to digits only and caps it at ten digits", () => {
    assert.equal(normalizePhoneDigits("(903) 555-0199"), "9035550199");
    assert.equal(normalizePhoneDigits("+1 903-555-0199"), "9035550199");
    assert.equal(isValidTenDigitPhone("9035550199"), true);
    assert.equal(isValidTenDigitPhone("+1 903-555-0199"), true);
    assert.equal(isValidTenDigitPhone("1903555019"), false);
    assert.equal(isValidTenDigitPhone("90355501999"), false);
  });

  it("allows continuing when a radio step has a selected answer", () => {
    assert.equal(getNextStep(0, { claimant: "Myself" }), 1);
  });

  it("stays on the symptom step until at least one symptom is selected", () => {
    assert.equal(getNextStep(1, { symptoms: [] }), 1);
    assert.equal(getNextStep(1, { symptoms: ["Headaches or migraines"] }), 2);
  });

  it("collects supported attribution parameters from a URL", () => {
    const params = collectUtmParams(
      "https://example.com/new_patient?utm_source=facebook&utm_campaign=47voucher&fbclid=abc123&ignored=true"
    );

    assert.deepEqual(params, {
      utm_source: "facebook",
      utm_campaign: "47voucher",
      fbclid: "abc123",
    });
  });

  it("builds a spreadsheet-ready payload with flattened answers and attribution", () => {
    const payload = buildLeadPayload(
      {
        claimant: "My spouse",
        symptoms: ["Neck pain or stiffness", "Back pain or discomfort"],
        symptomDuration: "More than 3 months",
        fullName: "Jordan Patient",
        phone: "(903) 555-0199",
        email: "jordan@example.com",
        dateOfBirth: "1978-01-02",
      },
      {
        utm_source: "google",
        utm_medium: "cpc",
      },
      "2026-05-28T15:00:00.000Z"
    );

    assert.deepEqual(payload, {
      submitted_at: "2026-05-28T15:00:00.000Z",
      offer: "47 Voucher",
      page: "new_patient",
      claimant: "My spouse",
      symptoms: "Neck pain or stiffness; Back pain or discomfort",
      symptom_duration: "More than 3 months",
      full_name: "Jordan Patient",
      phone: "9035550199",
      email: "jordan@example.com",
      date_of_birth: "1978-01-02",
      utm_source: "google",
      utm_medium: "cpc",
    });
  });

  it("posts to Google Apps Script without a CORS preflight", async () => {
    let capturedUrl = "";
    let capturedOptions = {};
    const fetcher = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return { ok: true };
    };

    await submitLead(
      { full_name: "Test Patient", phone: "903-555-0199" },
      "https://script.google.com/macros/s/example/exec",
      fetcher
    );

    assert.equal(capturedUrl, "https://script.google.com/macros/s/example/exec");
    assert.equal(capturedOptions.method, "POST");
    assert.equal(capturedOptions.mode, "no-cors");
    assert.equal(capturedOptions.headers["Content-Type"], "text/plain;charset=utf-8");
    assert.equal(capturedOptions.body, '{"full_name":"Test Patient","phone":"903-555-0199"}');
  });

  it("parses JSON API lead submissions and returns the generated lead id", async () => {
    const result = await submitLead(
      { full_name: "Test Patient", phone: "9035550199" },
      "/api/leads",
      async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, lead_id: "lead_test_123" }),
      })
    );

    assert.equal(result.mode, "remote");
    assert.equal(result.lead_id, "lead_test_123");
  });

  it("recognizes workspace-domain Google Apps Script URLs", async () => {
    let capturedOptions = {};
    const fetcher = async (_url, options) => {
      capturedOptions = options;
      return { ok: true };
    };

    await submitLead(
      { full_name: "Test Patient", phone: "903-555-0199" },
      "https://script.google.com/a/macros/example.com/s/deployment/exec",
      fetcher
    );

    assert.equal(capturedOptions.mode, "no-cors");
  });
});
