import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  APPOINTMENT_STORAGE_KEY,
  META_PIXEL_ID,
  THANK_YOU_TRACKING_KEY,
  buildMetaEventId,
  parseSkedPortalMessage,
  trackMetaCustomEvent,
  trackMetaEvent,
  trackThankYouPage,
  handleSkedPortalMessage,
} from "../src/tracking.js";

describe("Meta Pixel tracking", () => {
  it("loads the new landing page pixel and tracks PageView", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

    assert.match(html, /connect\.facebook\.net\/en_US\/fbevents\.js/);
    assert.match(html, /fbq\('init', '1530994548821973'\)/);
    assert.match(html, /fbq\('track', 'PageView'\)/);
    assert.match(html, /facebook\.com\/tr\?id=1530994548821973&ev=PageView&noscript=1/);
  });

  it("loads the pixel on the hosted booking page", async () => {
    const html = await readFile(new URL("../booking.html", import.meta.url), "utf8");

    assert.match(html, /connect\.facebook\.net\/en_US\/fbevents\.js/);
    assert.match(html, new RegExp(`fbq\\('init', '${META_PIXEL_ID}'\\)`));
    assert.match(html, /fbq\('track', 'PageView'\)/);
    assert.match(html, /id="sked-portal"/);
    assert.match(html, /data-sked-open-public/);
    assert.doesNotMatch(html, /portal\.sked\.life\/new-patient\?key=b223eea8319bb9b512ef3a215112d2c8d9ca874742f39cd65692dde58af3c38c/);
  });

  it("loads the pixel on the hosted appointment confirmation page", async () => {
    const html = await readFile(new URL("../thank-you.html", import.meta.url), "utf8");

    assert.match(html, /connect\.facebook\.net\/en_US\/fbevents\.js/);
    assert.match(html, new RegExp(`fbq\\('init', '${META_PIXEL_ID}'\\)`));
    assert.match(html, /fbq\('track', 'PageView'\)/);
  });

  it("tracks form fills as Lead events", () => {
    const calls = [];
    const didTrack = trackMetaEvent(
      "Lead",
      { content_name: "Adopt Chiropractic $47 Voucher" },
      (...args) => calls.push(args)
    );

    assert.equal(didTrack, true);
    assert.deepEqual(calls, [
      [
        "track",
        "Lead",
        {
          content_name: "Adopt Chiropractic $47 Voucher",
          currency: "USD",
        },
      ],
    ]);
  });

  it("supports Meta event IDs for browser/server deduplication", () => {
    const calls = [];
    const didTrack = trackMetaEvent(
      "Lead",
      { content_name: "Adopt Chiropractic $47 Voucher" },
      (...args) => calls.push(args),
      { eventID: buildMetaEventId("Lead", "lead_fixed") }
    );

    assert.equal(didTrack, true);
    assert.equal(buildMetaEventId("Schedule", "lead_fixed"), "schedule:lead_fixed");
    assert.deepEqual(calls, [
      [
        "track",
        "Lead",
        {
          content_name: "Adopt Chiropractic $47 Voucher",
          currency: "USD",
        },
        {
          eventID: "lead:lead_fixed",
        },
      ],
    ]);
  });

  it("tracks custom Meta events without contact or health fields", () => {
    const calls = [];
    const didTrack = trackMetaCustomEvent(
      "ThankYouPage",
      {
        content_name: "Adopt Chiropractic Appointment Thank You",
        status: "scheduled",
      },
      (...args) => calls.push(args)
    );

    assert.equal(didTrack, true);
    assert.deepEqual(calls, [
      [
        "trackCustom",
        "ThankYouPage",
        {
          content_name: "Adopt Chiropractic Appointment Thank You",
          status: "scheduled",
        },
      ],
    ]);
    const parameters = calls[0][2];
    for (const forbiddenKey of ["email", "phone", "birthdate", "dateOfBirth", "symptoms", "fullName"]) {
      assert.equal(Object.hasOwn(parameters, forbiddenKey), false);
    }
    assert.doesNotMatch(JSON.stringify(Object.values(parameters)), /@|9035550199|neck pain|migraine/i);
  });

  it("tracks parameter-free Schedule and ThankYouPage events once per browser session", () => {
    const calls = [];
    const saved = new Map();
    const storage = {
      getItem: (key) => saved.get(key) || null,
      setItem: (key, value) => saved.set(key, value),
    };
    const fbq = (...args) => calls.push(args);

    assert.equal(trackThankYouPage({ fbq, storage }), true);
    assert.equal(trackThankYouPage({ fbq, storage }), false);
    assert.equal(saved.get(THANK_YOU_TRACKING_KEY), "1");
    assert.deepEqual(calls, [
      ["track", "Schedule", {}],
      [
        "trackCustom",
        "ThankYouPage",
        {},
      ],
    ]);
  });

  it("parses only trusted SKED confirmation messages", () => {
    const message = {
      actionType: "confirm",
      payload: {
        date: "Mon, Aug 25, 2025 1:30 PM America/New_York",
      },
    };

    assert.deepEqual(
      parseSkedPortalMessage({
        origin: "https://portal.sked.life",
        data: JSON.stringify(message),
      }),
      message
    );

    assert.equal(
      parseSkedPortalMessage({
        origin: "https://example.com",
        data: JSON.stringify(message),
      }),
      null
    );

    assert.equal(
      parseSkedPortalMessage({
        origin: "https://portal.sked.life",
        data: "not json",
      }),
      null
    );
  });

  it("tracks confirmed SKED appointments as Schedule events and redirects first-party", () => {
    const calls = [];
    const saved = new Map();
    const location = { href: "" };
    let redirectTask;
    const appointment = {
      name: "firstName lastName",
      email: "email@address.com",
      date: "Mon, Aug 25, 2025 1:30 PM America/New_York",
      systemDate: "08-25-2025 01:30 PM",
      phone: "+11234567890",
    };

    const result = handleSkedPortalMessage(
      {
        origin: "https://portal.sked.life",
        data: JSON.stringify({
          actionType: "confirm",
          payload: appointment,
          url: "https://chiropractorinlongview.info/thank-you",
        }),
      },
      {
        fbq: (...args) => calls.push(args),
        metaEventId: "schedule:lead_fixed",
        storage: {
          setItem: (key, value) => saved.set(key, value),
        },
        location,
        setTimeout: (task) => {
          redirectTask = task;
        },
      }
    );

    assert.equal(result.confirmed, true);
    assert.equal(result.redirectUrl, "/thank-you");
    assert.deepEqual(calls, [
      [
        "track",
        "Schedule",
        {
          content_name: "Adopt Chiropractic New Patient Appointment",
          status: "confirmed",
        },
        {
          eventID: "schedule:lead_fixed",
        },
      ],
    ]);
    assert.deepEqual(JSON.parse(saved.get(APPOINTMENT_STORAGE_KEY)), appointment);

    redirectTask();
    assert.equal(location.href, "/thank-you");
  });

  it("has removed the old Meta pixel id from all public tracking surfaces", async () => {
    const files = [
      "../index.html",
      "../booking.html",
      "../thank-you.html",
      "../src/tracking.js",
      "../src/thank-you.js",
    ];

    for (const file of files) {
      const content = await readFile(new URL(file, import.meta.url), "utf8");
      assert.doesNotMatch(content, /623787533951371/, `${file} still references the old pixel`);
    }
  });
});
