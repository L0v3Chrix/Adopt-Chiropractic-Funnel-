import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

const readRootFile = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

describe("hosted legal pages", () => {
  it("keeps footer legal links on the hosted funnel domain", async () => {
    const landingHtml = await readRootFile("index.html");
    const bookingHtml = await readRootFile("booking.html");

    for (const html of [bookingHtml, landingHtml]) {
      assert.match(html, /href="\/privacy-policy"/);
      assert.match(html, /href="\/terms-and-conditions"/);
      assert.doesNotMatch(html, /href="https:\/\/chiropractorinlongview\.info\/privacy-policy"/);
      assert.doesNotMatch(html, /href="https:\/\/chiropractorinlongview\.info\/tc"/);
    }
  });

  it("hosts the privacy policy locally", async () => {
    const html = await readRootFile("privacy-policy.html");

    assert.match(html, /<title>Privacy Policy \| Adopt Chiropractic<\/title>/);
    assert.match(html, /This Privacy Policy describes how Adopt Chiropractic/);
    assert.match(html, /href="\/"/);
    assert.doesNotMatch(html, /chiropractorinlongview\.info/);
  });

  it("hosts the terms and conditions locally", async () => {
    const html = await readRootFile("tc.html");

    assert.match(html, /<title>Terms and Conditions \| Adopt Chiropractic<\/title>/);
    assert.match(html, /These Terms and Conditions/);
    assert.match(html, /href="\/privacy-policy"/);
    assert.match(html, /laws of Texas/);
    assert.doesNotMatch(html, /chiropractorinlongview\.info/);
  });
});
