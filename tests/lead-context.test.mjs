import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  LEAD_CONTEXT_STORAGE_KEY,
  loadLeadContext,
  saveLeadContext,
  sendAppointmentConfirmation,
} from "../src/lead-context.js";

describe("lead context", () => {
  it("saves and loads the generated lead id for booking confirmation matching", () => {
    const saved = new Map();
    const storage = {
      getItem: (key) => saved.get(key) || null,
      setItem: (key, value) => saved.set(key, value),
    };

    saveLeadContext({ lead_id: "lead_fixed" }, storage);

    assert.equal(saved.has(LEAD_CONTEXT_STORAGE_KEY), true);
    assert.deepEqual(loadLeadContext(storage), { lead_id: "lead_fixed" });
  });

  it("sends appointment confirmation with lead_id using keepalive fetch", async () => {
    let capturedUrl = "";
    let capturedOptions = {};
    const result = await sendAppointmentConfirmation(
      { lead_id: "lead_fixed" },
      { date: "Mon, Aug 25, 2026 1:30 PM America/Chicago" },
      {
        fetcher: async (url, options) => {
          capturedUrl = url;
          capturedOptions = options;
          return { ok: true };
        },
      }
    );

    assert.equal(result, true);
    assert.equal(capturedUrl, "/api/appointments/confirm");
    assert.equal(capturedOptions.keepalive, true);
    assert.match(capturedOptions.body, /"lead_id":"lead_fixed"/);
    assert.match(capturedOptions.body, /"sked_payload"/);
  });

  it("wires the funnel submit and booking page to the lead context", async () => {
    const appJs = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
    const bookingJs = await readFile(new URL("../src/booking.js", import.meta.url), "utf8");

    assert.match(appJs, /saveLeadContext/);
    assert.match(appJs, /result\.lead_id/);
    assert.match(bookingJs, /loadLeadContext/);
    assert.match(bookingJs, /sendAppointmentConfirmation/);
  });
});
