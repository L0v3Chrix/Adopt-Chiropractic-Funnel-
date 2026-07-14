import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("Vercel routes", () => {
  it("keeps the form at root and serves booking and thank-you as physical clean URLs", async () => {
    const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
    const landingHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
    const bookingHtml = await readFile(new URL("../booking.html", import.meta.url), "utf8");
    const thankYouHtml = await readFile(new URL("../thank-you.html", import.meta.url), "utf8");
    const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

    assert.deepEqual(config.rewrites, [
      {
        source: "/terms-and-conditions",
        destination: "/tc",
      },
      {
        source: "/api/admin/leads/:lead_id/call-attempt",
        destination: "/api/admin/call-attempt?lead_id=:lead_id",
      },
      {
        source: "/api/admin/leads/:lead_id/status",
        destination: "/api/admin/status?lead_id=:lead_id",
      },
    ]);
    assert.deepEqual(config.redirects, [
      {
        source: "/thankyou",
        destination: "/thank-you",
        permanent: false,
      },
    ]);
    assert.deepEqual(config.crons, [
      {
        path: "/api/cron/unbooked-alerts",
        schedule: "* * * * *",
      },
      {
        path: "/api/cron/daily-report",
        schedule: "30 * * * *",
      },
    ]);
    assert.match(landingHtml, /data-funnel-form/);
    assert.match(bookingHtml, /id="sked-portal"/);
    assert.match(bookingHtml, /data-sked-portal/);
    assert.match(bookingHtml, /data-sked-open-public/);
    assert.doesNotMatch(bookingHtml, /portal\.sked\.life\/new-patient\?key=/);
    assert.doesNotMatch(bookingHtml, /window\.addEventListener\('message'/);
    assert.doesNotMatch(bookingHtml, /padding-top:\s*310%/);
    assert.match(styles, /min-height:\s*760px/);
    assert.match(styles, /min-height:\s*1350px/);
    assert.match(styles, /min-height:\s*1200px/);
    assert.doesNotMatch(styles, /padding-top:\s*310%/);
    assert.match(thankYouHtml, /<title>Thank You \| Adopt Chiropractic<\/title>/);
  });

  it("keeps old clean URLs as physical redirect shims", async () => {
    const legacyLandingHtml = await readFile(new URL("../new_patient.html", import.meta.url), "utf8");
    const legacyConfirmationHtml = await readFile(
      new URL("../appointment-confirmed.html", import.meta.url),
      "utf8"
    );

    assert.match(legacyLandingHtml, /window\.location\.replace\(target\)/);
    assert.match(legacyLandingHtml, /Continue to voucher form/);
    assert.match(legacyConfirmationHtml, /window\.location\.replace\(target\)/);
    assert.match(legacyConfirmationHtml, /Continue to thank-you page/);
  });
});
