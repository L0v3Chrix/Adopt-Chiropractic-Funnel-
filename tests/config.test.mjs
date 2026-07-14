import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APPOINTMENT_CONFIRMATION_URL,
  ADMIN_SKED_EMBED_URL,
  BOOKING_URL,
  PUBLIC_SKED_EMBED_URL,
  SCHEDULING_URL,
  SKED_EMBED_URL,
} from "../src/config.js";

describe("funnel configuration", () => {
  it("redirects completed voucher leads to the hosted booking page", () => {
    assert.equal(BOOKING_URL, "/booking");
    assert.equal(SCHEDULING_URL, BOOKING_URL);
  });

  it("keeps separate public and front-desk SKED calendar URLs configurable", () => {
    assert.equal(SKED_EMBED_URL, PUBLIC_SKED_EMBED_URL);

    for (const embedUrl of [PUBLIC_SKED_EMBED_URL, ADMIN_SKED_EMBED_URL]) {
      const url = new URL(embedUrl);

      assert.equal(url.origin, "https://portal.sked.life");
      assert.equal(url.pathname, "/new-patient");
      assert.equal(
        url.searchParams.get("key"),
        "42d27fc1a5e2abc5f9974882521f5ac8a6fb6b4a4b66d5879952a87f23cc56cf"
      );
    }
  });

  it("uses a first-party appointment confirmation route", () => {
    assert.equal(APPOINTMENT_CONFIRMATION_URL, "/thank-you");
  });
});
