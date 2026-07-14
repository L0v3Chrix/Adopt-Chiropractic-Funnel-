import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("front desk app shell", () => {
  it("hosts an authenticated admin lead queue with SKED booking support", async () => {
    const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
    const js = await readFile(new URL("../src/admin.js", import.meta.url), "utf8");

    assert.match(html, /data-admin-login/);
    assert.match(html, /data-lead-list/);
    assert.match(html, /data-lead-work-panel/);
    assert.match(html, /data-sked-admin-portal/);
    assert.match(html, /data-sked-admin-open/);
    assert.doesNotMatch(html, /portal\.sked\.life\/new-patient\?key=/);
    assert.doesNotMatch(html, /window\.addEventListener\('message'/);
    assert.match(js, /\/api\/admin\/config/);
    assert.match(js, /\/api\/admin\/leads/);
    assert.match(js, /call-attempt/);
    assert.match(js, /\/api\/appointments\/confirm/);
    assert.match(js, /actionType === "get-user"/);
    assert.match(js, /ADMIN_SKED_EMBED_URL/);
    assert.match(js, /setAdminState\("login"\)/);
    assert.match(js, /setAdminState\("app"\)/);
  });

  it("moves mobile lead selection into a focused work panel", async () => {
    const js = await readFile(new URL("../src/admin.js", import.meta.url), "utf8");
    const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

    assert.match(js, /MOBILE_WORK_PANEL_QUERY/);
    assert.match(js, /matchMedia\(MOBILE_WORK_PANEL_QUERY\)/);
    assert.match(js, /showMobileWorkPanel\(\)/);
    assert.match(js, /function showMobileQueue/);
    assert.match(js, /scrollIntoView\(\{\s*behavior:\s*"smooth",\s*block:\s*"start"\s*\}\)/);
    assert.match(js, /data-mobile-back-to-queue/);
    assert.match(js, /data-mobile-book-jump/);

    assert.match(styles, /\[data-mobile-panel="work"\]\s+\.admin-toolbar/);
    assert.match(styles, /\[data-mobile-panel="work"\]\s+\.lead-list/);
    assert.match(styles, /\.mobile-lead-actions/);
    assert.match(styles, /\.call-form\s*\{\s*order:\s*2;/);
    assert.match(styles, /\.lead-facts\s*\{\s*[^}]*order:\s*3;/s);
  });

  it("requests magic links through the first-party login-link endpoint", async () => {
    const js = await readFile(new URL("../src/admin.js", import.meta.url), "utf8");
    const configApi = await readFile(new URL("../api/admin/config.js", import.meta.url), "utf8");

    assert.match(js, /\/api\/admin\/login-link/);
    assert.doesNotMatch(js, /\/auth\/v1\/otp/);
    assert.doesNotMatch(js, /apikey/);
    assert.doesNotMatch(js, /email_redirect_to/);
    assert.match(js, /login_link_rate_limited/);
    assert.match(js, /Too many login links requested/);
    assert.match(js, /LOGIN_LINK_REQUESTED_AT_KEY/);
    assert.match(js, /LOGIN_LINK_COOLDOWN_SECONDS = 60/);
    assert.match(js, /getLoginLinkCooldownRemainingSeconds/);
    assert.match(js, /getLastLoginLinkRequest/);
    assert.match(js, /buildLoginLinkReuseMessage/);
    assert.match(js, /rememberLoginLinkRequest\(email\)/);
    assert.match(js, /normalizeLoginEmail/);
    assert.match(configApi, /admin_redirect_url/);
  });

  it("tracks attempts, prepopulates follow-up, and advances to the next lead", async () => {
    const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
    const js = await readFile(new URL("../src/admin.js", import.meta.url), "utf8");
    const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

    assert.match(html, /<option value="unresponsive">Unresponsive<\/option>/);
    assert.match(js, /unresponsive:\s*"Unresponsive"/);
    assert.match(js, /FOLLOW_UP_CADENCE_HOURS\s*=\s*\[24,\s*72,\s*48\]/);
    assert.match(js, /function sortLeadQueue/);
    assert.match(js, /function getCallableQueue/);
    assert.match(js, /function buildDefaultNextFollowUpValue/);
    assert.match(js, /function toDatetimeLocalInputValue/);
    assert.match(js, /name="next_follow_up_at"\s+value="\$\{escapeHtml\(buildDefaultNextFollowUpValue\(lead\)\)\}"/);
    assert.match(js, /formatAttemptCount\(lead\)/);
    assert.match(js, /attempt-pill/);
    assert.match(js, /previousQueueIds/);
    assert.match(js, /loadLeads\(\{\s*preserveSelection:\s*false\s*\}\)/);
    assert.match(js, /function selectNextLeadAfter/);
    assert.match(js, /No active leads in this queue/);
    assert.match(js, /Could not log call/);

    assert.match(styles, /\.attempt-pill/);
    assert.match(styles, /\.lead-row\.is-buried/);
    assert.match(styles, /\.lead-row-meta/);
    assert.doesNotMatch(styles, /padding-top:\s*310%/);
  });
});
