import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleAppointmentConfirmRequest } from "../api/appointments/confirm.js";
import { handleLeadRequest } from "../api/leads.js";
import { handleCallAttemptRequest } from "../api/admin/call-attempt.js";
import { handleAdminLeadsRequest } from "../api/admin/leads.js";
import { handleAdminLoginLinkRequest } from "../api/admin/login-link.js";
import {
  buildLeadId,
  buildLeadRecord,
  getFollowUpCadenceHours,
  normalizeStatus,
  statusFromCallOutcome,
} from "../api/_lib/leads.js";

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(key, value) {
      this.headers[key] = value;
    },
    end(body) {
      this.body = body;
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

describe("lead follow-up API", () => {
  it("builds stable lead records with generated ids and normalized status fields", () => {
    assert.match(buildLeadId(() => 0.123456789), /^lead_/);

    const record = buildLeadRecord(
      {
        submitted_at: "2026-06-10T15:00:00.000Z",
        full_name: "Jordan Patient",
        phone: "9035550199",
        email: "jordan@example.com",
      },
      { leadIdFactory: () => "lead_fixed" }
    );

    assert.equal(record.id, "lead_fixed");
    assert.equal(record.status, "unbooked");
    assert.equal(record.full_name, "Jordan Patient");
    assert.equal(record.source_payload.phone, "9035550199");
  });

  it("supports unresponsive status and 24/72/48 follow-up cadence helpers", () => {
    assert.equal(normalizeStatus("unresponsive"), "unresponsive");
    assert.equal(statusFromCallOutcome("no_answer", { nextAttemptCount: 3 }), "unresponsive");
    assert.equal(statusFromCallOutcome("voicemail", { nextAttemptCount: 2 }), "needs_follow_up");
    assert.equal(statusFromCallOutcome("booked", { nextAttemptCount: 3 }), "booked");
    assert.equal(getFollowUpCadenceHours({ contact_attempt_count: 0 }), 24);
    assert.equal(getFollowUpCadenceHours({ contact_attempt_count: 1 }), 72);
    assert.equal(getFollowUpCadenceHours({ contact_attempt_count: 2 }), 48);
  });

  it("POST /api/leads writes to Supabase and Sheets and returns lead_id", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: "lead_fixed" }],
        text: async () => "ok",
      };
    };

    await handleLeadRequest(
      {
        method: "POST",
        body: {
          submitted_at: "2026-06-10T15:00:00.000Z",
          full_name: "Jordan Patient",
          phone: "9035550199",
          email: "jordan@example.com",
        },
      },
      res,
      {
        fetcher,
        leadIdFactory: () => "lead_fixed",
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().lead_id, "lead_fixed");
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /\/rest\/v1\/leads/);
    assert.match(calls[1].url, /script\.google\.com/);
    const sheetBody = JSON.parse(calls[1].options.body);
    assert.equal(sheetBody.action, "upsert_lead");
    assert.equal(sheetBody.full_name, "Jordan Patient");
    assert.equal(sheetBody.lead.full_name, "Jordan Patient");
  });

  it("POST /api/leads sends a privacy-safe CAPI Lead after Supabase save", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: "lead_fixed" }],
        text: async () => JSON.stringify({ ok: true }),
      };
    };

    await handleLeadRequest(
      {
        method: "POST",
        url: "/api/leads",
        headers: {
          host: "new.chiropractorinlongview.com",
          "user-agent": "Test Browser",
          "x-forwarded-for": "203.0.113.10",
        },
        body: {
          submitted_at: "2026-06-10T15:00:00.000Z",
          full_name: "Jordan Patient",
          phone: "9035550199",
          email: "jordan@example.com",
          symptoms: "Neck pain",
          date_of_birth: "1978-01-02",
        },
      },
      res,
      {
        fetcher,
        leadIdFactory: () => "lead_fixed",
        now: () => new Date("2026-06-16T15:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
          META_CAPI_ACCESS_TOKEN: "secret-token",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().meta.ok, true);
    const metaCall = calls.find((call) => call.url.includes("graph.facebook.com"));
    assert.ok(metaCall);
    const body = JSON.parse(metaCall.options.body);
    assert.equal(body.data[0].event_name, "Lead");
    assert.equal(body.data[0].event_id, "lead:lead_fixed");
    assert.equal(body.data[0].event_source_url, "https://new.chiropractorinlongview.com/");
    assert.equal(body.data[0].custom_data.content_name, "Adopt Chiropractic $47 Voucher");
    assert.equal(body.data[0].custom_data.currency, "USD");
    assert.doesNotMatch(JSON.stringify(body), /Jordan Patient|9035550199|jordan@example\.com|Neck pain|1978-01-02/i);
  });

  it("POST /api/appointments/confirm marks matching lead booked and mirrors to Sheets", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: "lead_fixed" }],
        text: async () => "ok",
      };
    };

    await handleAppointmentConfirmRequest(
      {
        method: "POST",
        body: {
          lead_id: "lead_fixed",
          sked_payload: {
            date: "Mon, Aug 25, 2026 1:30 PM America/Chicago",
            email: "jordan@example.com",
          },
        },
      },
      res,
      {
        fetcher,
        now: () => new Date("2026-06-10T16:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
    assert.match(calls[0].url, /\/rest\/v1\/leads\?id=eq\.lead_fixed/);
    assert.match(calls[1].url, /\/rest\/v1\/appointments/);
    assert.match(calls[2].options.body, /"action":"record_appointment"/);
  });

  it("POST /api/appointments/confirm sends a CAPI Schedule event after successful writes", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: "lead_fixed" }],
        text: async () => JSON.stringify({ ok: true }),
      };
    };

    await handleAppointmentConfirmRequest(
      {
        method: "POST",
        url: "/api/appointments/confirm",
        headers: {
          host: "new.chiropractorinlongview.com",
          "user-agent": "Test Browser",
          "x-forwarded-for": "203.0.113.10",
        },
        body: {
          lead_id: "lead_fixed",
          sked_payload: {
            date: "Mon, Aug 25, 2026 1:30 PM America/Chicago",
            email: "jordan@example.com",
            phone: "+19035550199",
          },
        },
      },
      res,
      {
        fetcher,
        now: () => new Date("2026-06-16T15:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
          META_CAPI_ACCESS_TOKEN: "secret-token",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().meta.ok, true);
    const metaCall = calls.find((call) => call.url.includes("graph.facebook.com"));
    assert.ok(metaCall);
    const body = JSON.parse(metaCall.options.body);
    assert.equal(body.data[0].event_name, "Schedule");
    assert.equal(body.data[0].event_id, "schedule:lead_fixed");
    assert.equal(body.data[0].event_source_url, "https://new.chiropractorinlongview.com/booking");
    assert.equal(body.data[0].custom_data.status, "confirmed");
    assert.doesNotMatch(JSON.stringify(body), /jordan@example\.com|9035550199|Aug 25/i);
  });

  it("POST /api/admin/call-attempt moves a third non-terminal attempt to unresponsive", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = createCallAttemptFetcher(calls, {
      id: "lead_fixed",
      status: "needs_follow_up",
      contact_attempt_count: 2,
      unresponsive_at: null,
    });

    await handleCallAttemptRequest(
      {
        method: "POST",
        headers: { authorization: "Bearer token" },
        query: { lead_id: "lead_fixed" },
        body: {
          outcome: "no_answer",
          notes: "No answer on third try.",
          next_follow_up_at: "2026-06-20T15:00:00.000Z",
        },
      },
      res,
      {
        fetcher,
        now: () => new Date("2026-06-15T16:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
    assert.equal(res.json().lead.status, "unresponsive");
    assert.equal(res.json().lead.contact_attempt_count, 3);
    assert.equal(res.json().lead.next_follow_up_at, null);

    const leadPatchCall = calls.find((call) => call.url.includes("/rest/v1/leads?id=eq.lead_fixed"));
    const leadPatch = JSON.parse(leadPatchCall.options.body);
    assert.equal(leadPatch.status, "unresponsive");
    assert.equal(leadPatch.contact_attempt_count, 3);
    assert.equal(leadPatch.next_follow_up_at, null);
    assert.equal(leadPatch.unresponsive_at, "2026-06-15T16:00:00.000Z");

    const sheetCall = calls.find((call) => call.url.includes("script.google.com"));
    const sheetBody = JSON.parse(sheetCall.options.body);
    assert.equal(sheetBody.lead.status, "unresponsive");
    assert.equal(sheetBody.lead.contact_attempt_count, 3);
  });

  it("POST /api/admin/call-attempt increments a second voicemail and preserves next follow-up", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = createCallAttemptFetcher(calls, {
      id: "lead_fixed",
      status: "needs_follow_up",
      contact_attempt_count: 1,
      unresponsive_at: null,
    });

    await handleCallAttemptRequest(
      {
        method: "POST",
        headers: { authorization: "Bearer token" },
        query: { lead_id: "lead_fixed" },
        body: {
          outcome: "voicemail",
          notes: "Left voicemail.",
          next_follow_up_at: "2026-06-18T15:00:00.000Z",
        },
      },
      res,
      {
        fetcher,
        now: () => new Date("2026-06-15T16:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().lead.status, "needs_follow_up");
    assert.equal(res.json().lead.contact_attempt_count, 2);
    assert.equal(res.json().lead.next_follow_up_at, "2026-06-18T15:00:00.000Z");

    const leadPatchCall = calls.find((call) => call.url.includes("/rest/v1/leads?id=eq.lead_fixed"));
    const leadPatch = JSON.parse(leadPatchCall.options.body);
    assert.equal(leadPatch.status, "needs_follow_up");
    assert.equal(leadPatch.contact_attempt_count, 2);
    assert.equal(leadPatch.next_follow_up_at, "2026-06-18T15:00:00.000Z");
    assert.equal(leadPatch.unresponsive_at, null);

    const sheetCall = calls.find((call) => call.url.includes("script.google.com"));
    const sheetBody = JSON.parse(sheetCall.options.body);
    assert.equal(sheetBody.lead.status, "needs_follow_up");
    assert.equal(sheetBody.lead.contact_attempt_count, 2);
  });

  it("POST /api/admin/call-attempt fails closed when the lead patch fails", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = createCallAttemptFetcher(
      calls,
      {
        id: "lead_fixed",
        status: "needs_follow_up",
        contact_attempt_count: 1,
        unresponsive_at: null,
      },
      { leadPatchStatus: 400 }
    );

    await handleCallAttemptRequest(
      {
        method: "POST",
        headers: { authorization: "Bearer token" },
        query: { lead_id: "lead_fixed" },
        body: {
          outcome: "voicemail",
          notes: "Left voicemail.",
          next_follow_up_at: "2026-06-18T15:00:00.000Z",
        },
      },
      res,
      {
        fetcher,
        now: () => new Date("2026-06-15T16:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.json(), { ok: false, error: "lead_update_failed" });
    assert.equal(calls.some((call) => call.url.includes("/rest/v1/status_events")), false);
    assert.equal(calls.some((call) => call.url.includes("script.google.com")), false);
  });

  it("POST /api/admin/call-attempt fails closed when the status event insert fails", async () => {
    const calls = [];
    const res = createResponse();
    const fetcher = createCallAttemptFetcher(
      calls,
      {
        id: "lead_fixed",
        status: "needs_follow_up",
        contact_attempt_count: 1,
        unresponsive_at: null,
      },
      { statusEventStatus: 500 }
    );

    await handleCallAttemptRequest(
      {
        method: "POST",
        headers: { authorization: "Bearer token" },
        query: { lead_id: "lead_fixed" },
        body: {
          outcome: "voicemail",
          notes: "Left voicemail.",
          next_follow_up_at: "2026-06-18T15:00:00.000Z",
        },
      },
      res,
      {
        fetcher,
        now: () => new Date("2026-06-15T16:00:00.000Z"),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.json(), { ok: false, error: "status_event_insert_failed" });
    assert.equal(calls.some((call) => call.url.includes("script.google.com")), false);
  });

  it("GET /api/admin/leads rejects unauthenticated users", async () => {
    const res = createResponse();

    await handleAdminLeadsRequest(
      { method: "GET", headers: {} },
      res,
      {
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
        },
      }
    );

    assert.equal(res.statusCode, 401);
  });

  it("GET /api/admin/leads rejects users outside the allowlist", async () => {
    const res = createResponse();
    const fetcher = async (url) => {
      if (String(url).includes("/auth/v1/user")) {
        return { ok: true, json: async () => ({ email: "someone@example.com" }) };
      }
      throw new Error("should not query leads");
    };

    await handleAdminLeadsRequest(
      { method: "GET", headers: { authorization: "Bearer token" } },
      res,
      {
        fetcher,
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          SUPABASE_SERVICE_ROLE_KEY: "service",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
        },
      }
    );

    assert.equal(res.statusCode, 403);
  });

  it("POST /api/admin/login-link returns a safe success response for invalid emails", async () => {
    const res = createResponse();
    const calls = [];

    await handleAdminLoginLinkRequest(
      { method: "POST", body: { email: "not-allowed@example.com" } },
      res,
      {
        fetcher: async (url, options) => {
          calls.push({ url, options });
          throw new Error("should not call Supabase for non-allowlisted emails");
        },
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com",
          ADMIN_REDIRECT_URL: "https://new.chiropractorinlongview.com/admin",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    assert.equal(calls.length, 0);
  });

  it("GET /api/admin/login-link rejects non-POST requests", async () => {
    const res = createResponse();

    await handleAdminLoginLinkRequest({ method: "GET", body: {} }, res);

    assert.equal(res.statusCode, 405);
    assert.equal(res.headers.Allow, "POST");
  });

  it("POST /api/admin/login-link sends allowed emails to Supabase with the production redirect", async () => {
    const res = createResponse();
    const calls = [];

    await handleAdminLoginLinkRequest(
      { method: "POST", body: { email: "CHriX@the1322.com" } },
      res,
      {
        fetcher: async (url, options) => {
          calls.push({ url: String(url), options });
          return { ok: true, status: 200, text: async () => "{}" };
        },
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          ADMIN_ALLOWED_EMAILS: "etxchiro@gmail.com,chrix@the1322.com",
          ADMIN_REDIRECT_URL: "https://new.chiropractorinlongview.com/admin",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true });
    assert.equal(calls.length, 1);

    const url = new URL(calls[0].url);
    assert.equal(url.origin, "https://example.supabase.co");
    assert.equal(url.pathname, "/auth/v1/otp");
    assert.equal(url.searchParams.get("redirect_to"), "https://new.chiropractorinlongview.com/admin");
    assert.equal(calls[0].options.headers.apikey, "anon");
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      email: "chrix@the1322.com",
      create_user: false,
    });
  });

  it("POST /api/admin/login-link reuses a recent allowed-email request during the cooldown window", async () => {
    const firstRes = createResponse();
    const secondRes = createResponse();
    const calls = [];

    const request = { method: "POST", body: { email: "reuse@the1322.com" } };
    const options = {
      fetcher: async (url, fetchOptions) => {
        calls.push({ url: String(url), options: fetchOptions });
        return { ok: true, status: 200, text: async () => "{}" };
      },
      now: () => new Date("2026-06-15T18:00:00.000Z"),
      env: {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_ANON_KEY: "anon",
        ADMIN_ALLOWED_EMAILS: "reuse@the1322.com",
        ADMIN_REDIRECT_URL: "https://new.chiropractorinlongview.com/admin",
        ADMIN_LOGIN_LINK_COOLDOWN_SECONDS: "60",
      },
    };

    await handleAdminLoginLinkRequest(request, firstRes, options);
    await handleAdminLoginLinkRequest(
      request,
      secondRes,
      {
        ...options,
        now: () => new Date("2026-06-15T18:00:30.000Z"),
      }
    );

    assert.equal(firstRes.statusCode, 200);
    assert.deepEqual(firstRes.json(), { ok: true });
    assert.equal(secondRes.statusCode, 200);
    assert.equal(secondRes.json().ok, true);
    assert.equal(secondRes.json().reused, true);
    assert.equal(secondRes.json().retry_after_seconds, 30);
    assert.equal(calls.length, 1);
  });

  it("POST /api/admin/login-link sends a new allowed-email request after the cooldown window", async () => {
    const firstRes = createResponse();
    const secondRes = createResponse();
    const calls = [];

    const request = { method: "POST", body: { email: "fresh@the1322.com" } };
    const options = {
      fetcher: async (url, fetchOptions) => {
        calls.push({ url: String(url), options: fetchOptions });
        return { ok: true, status: 200, text: async () => "{}" };
      },
      now: () => new Date("2026-06-15T18:00:00.000Z"),
      env: {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_ANON_KEY: "anon",
        ADMIN_ALLOWED_EMAILS: "fresh@the1322.com",
        ADMIN_REDIRECT_URL: "https://new.chiropractorinlongview.com/admin",
        ADMIN_LOGIN_LINK_COOLDOWN_SECONDS: "60",
      },
    };

    await handleAdminLoginLinkRequest(request, firstRes, options);
    await handleAdminLoginLinkRequest(
      request,
      secondRes,
      {
        ...options,
        now: () => new Date("2026-06-15T18:01:01.000Z"),
      }
    );

    assert.equal(firstRes.statusCode, 200);
    assert.equal(secondRes.statusCode, 200);
    assert.equal(calls.length, 2);
  });

  it("POST /api/admin/login-link preserves Supabase email rate-limit failures", async () => {
    const res = createResponse();

    await handleAdminLoginLinkRequest(
      { method: "POST", body: { email: "limited@the1322.com" } },
      res,
      {
        fetcher: async () => ({
          ok: false,
          status: 429,
          text: async () => JSON.stringify({ error_code: "over_email_send_rate_limit" }),
        }),
        env: {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_ANON_KEY: "anon",
          ADMIN_ALLOWED_EMAILS: "limited@the1322.com",
          ADMIN_REDIRECT_URL: "https://new.chiropractorinlongview.com/admin",
        },
      }
    );

    assert.equal(res.statusCode, 429);
    assert.equal(res.json().error, "login_link_rate_limited");
  });
});

function createCallAttemptFetcher(calls, lead, failures = {}) {
  return async (url, options = {}) => {
    const urlText = String(url);
    calls.push({ url: urlText, options });

    if (urlText.includes("/auth/v1/user")) {
      return jsonResponse({ email: "etxchiro@gmail.com" });
    }

    if (urlText.includes("/rest/v1/leads?select=")) {
      return jsonResponse([lead]);
    }

    if (urlText.includes("/rest/v1/call_attempts")) {
      if (failures.callAttemptStatus) return jsonResponse({ error: "call insert failed" }, failures.callAttemptStatus);
      return jsonResponse([{ id: "call_fixed", ...JSON.parse(options.body) }]);
    }

    if (urlText.includes("/rest/v1/leads?id=eq.lead_fixed")) {
      if (failures.leadPatchStatus) return jsonResponse({ error: "lead patch failed" }, failures.leadPatchStatus);
      return jsonResponse([{ ...lead, ...JSON.parse(options.body) }]);
    }

    if (urlText.includes("/rest/v1/status_events")) {
      if (failures.statusEventStatus) return jsonResponse({ error: "status event failed" }, failures.statusEventStatus);
      return jsonResponse([{ id: "event_fixed", ...JSON.parse(options.body) }]);
    }

    if (urlText.includes("script.google.com")) {
      return jsonResponse({ ok: true });
    }

    throw new Error(`Unexpected fetch call: ${urlText}`);
  };
}

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  };
}
