import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  META_CAPI_DEFAULT_GRAPH_VERSION,
  META_CAPI_DEFAULT_PIXEL_ID,
  buildMetaCapiEvent,
  buildMetaEventId,
  sendMetaCapiEvent,
} from "../api/_lib/meta-capi.js";

describe("Meta Conversions API", () => {
  it("builds deterministic event ids for browser/server deduplication", () => {
    assert.equal(buildMetaEventId("Lead", "lead_fixed"), "lead:lead_fixed");
    assert.equal(buildMetaEventId("Schedule", "lead_fixed"), "schedule:lead_fixed");
  });

  it("builds privacy-safe server events without contact or health fields", () => {
    const event = buildMetaCapiEvent("Lead", {
      eventId: "lead:lead_fixed",
      eventSourceUrl: "https://new.chiropractorinlongview.com/?fbclid=abc123",
      now: () => new Date("2026-06-16T15:00:00.000Z"),
      request: {
        headers: {
          "user-agent": "Test Browser",
          "x-forwarded-for": "203.0.113.10, 10.0.0.1",
          cookie: "_fbp=fb.1.123.456; _fbc=fb.1.123.abc",
        },
      },
      customData: {
        content_name: "Adopt Chiropractic $47 Voucher",
        currency: "USD",
        status: "submitted",
        email: "jordan@example.com",
        phone: "9035550199",
        symptoms: "Neck pain",
        date_of_birth: "1978-01-02",
      },
    });

    assert.equal(event.event_name, "Lead");
    assert.equal(event.event_time, 1781622000);
    assert.equal(event.event_id, "lead:lead_fixed");
    assert.equal(event.action_source, "website");
    assert.equal(event.event_source_url, "https://new.chiropractorinlongview.com/?fbclid=abc123");
    assert.deepEqual(event.user_data, {
      client_ip_address: "203.0.113.10",
      client_user_agent: "Test Browser",
      fbc: "fb.1.123.abc",
      fbp: "fb.1.123.456",
    });
    assert.deepEqual(event.custom_data, {
      content_name: "Adopt Chiropractic $47 Voucher",
      currency: "USD",
      status: "submitted",
    });

    const serialized = JSON.stringify(event);
    for (const forbidden of ["jordan@example.com", "9035550199", "Neck pain", "1978-01-02"]) {
      assert.doesNotMatch(serialized, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    }
  });

  it("skips CAPI when no access token is configured", async () => {
    const calls = [];
    const result = await sendMetaCapiEvent("Lead", {
      eventId: "lead:lead_fixed",
      fetcher: async (...args) => calls.push(args),
      env: {},
    });

    assert.deepEqual(result, {
      ok: false,
      skipped: true,
      reason: "missing_meta_capi_access_token",
    });
    assert.equal(calls.length, 0);
  });

  it("posts CAPI events to the configured pixel and graph version", async () => {
    const calls = [];
    const result = await sendMetaCapiEvent("Schedule", {
      eventId: "schedule:lead_fixed",
      eventSourceUrl: "https://new.chiropractorinlongview.com/booking",
      now: () => new Date("2026-06-16T15:00:00.000Z"),
      request: {
        headers: {
          "user-agent": "Test Browser",
          "x-forwarded-for": "203.0.113.10",
        },
      },
      customData: {
        content_name: "Adopt Chiropractic New Patient Appointment",
        status: "confirmed",
      },
      fetcher: async (url, options) => {
        calls.push({ url: String(url), options });
        return {
          ok: true,
          status: 200,
          json: async () => ({ events_received: 1 }),
          text: async () => JSON.stringify({ events_received: 1 }),
        };
      },
      env: {
        META_CAPI_ACCESS_TOKEN: "secret-token",
        META_TEST_EVENT_CODE: "TEST94311",
      },
    });

    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      `https://graph.facebook.com/${META_CAPI_DEFAULT_GRAPH_VERSION}/${META_CAPI_DEFAULT_PIXEL_ID}/events`
    );
    assert.equal(calls[0].options.method, "POST");
    assert.equal(calls[0].options.headers["Content-Type"], "application/json");

    const body = JSON.parse(calls[0].options.body);
    assert.equal(body.access_token, "secret-token");
    assert.equal(body.test_event_code, "TEST94311");
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].event_name, "Schedule");
    assert.equal(body.data[0].event_id, "schedule:lead_fixed");
    assert.equal(body.data[0].user_data.client_ip_address, "203.0.113.10");
  });
});
