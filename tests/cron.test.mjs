import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleDailyReportCronRequest } from "../api/cron/daily-report.js";
import { handleUnbookedAlertsCronRequest } from "../api/cron/unbooked-alerts.js";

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

describe("cron automation endpoints", () => {
  it("rejects requests without the Vercel cron bearer token", async () => {
    const res = createResponse();

    await handleUnbookedAlertsCronRequest(
      { method: "GET", headers: {} },
      res,
      { env: { CRON_SECRET: "cron-secret" } }
    );

    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, "unauthorized_cron");
  });

  it("rejects daily report requests before evaluating the report window", async () => {
    const res = createResponse();

    await handleDailyReportCronRequest(
      { method: "GET", headers: {}, url: "/api/cron/daily-report" },
      res,
      {
        env: { CRON_SECRET: "cron-secret" },
        now: () => new Date("2026-06-10T16:30:00.000Z"),
      }
    );

    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, "unauthorized_cron");
  });

  it("calls the Sheet automation action for 15-minute unbooked alerts", async () => {
    const calls = [];
    const res = createResponse();

    await handleUnbookedAlertsCronRequest(
      { method: "GET", headers: { authorization: "Bearer cron-secret" } },
      res,
      {
        fetcher: async (url, options) => {
          calls.push({ url: String(url), options });
          return { ok: true, status: 200 };
        },
        env: {
          CRON_SECRET: "cron-secret",
          SHEET_AUTOMATION_TOKEN: "sheet-token",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().action, "process_unbooked_alerts");
    assert.equal(calls.length, 1);
    assert.equal(JSON.parse(calls[0].options.body).automation_token, "sheet-token");
  });

  it("calls the Sheet automation action for the Central-time daily report when forced", async () => {
    const calls = [];
    const res = createResponse();

    await handleDailyReportCronRequest(
      {
        method: "GET",
        headers: { authorization: "Bearer cron-secret" },
        url: "/api/cron/daily-report?force=1",
      },
      res,
      {
        fetcher: async (url, options) => {
          calls.push({ url: String(url), options });
          return { ok: true, status: 200 };
        },
        env: {
          CRON_SECRET: "cron-secret",
          SHEET_AUTOMATION_TOKEN: "sheet-token",
          SHEET_WEBHOOK_URL: "https://script.google.com/macros/s/example/exec",
        },
        now: () => new Date("2026-06-10T16:30:00.000Z"),
      }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().action, "send_daily_report");
    assert.equal(JSON.parse(calls[0].options.body).action, "send_daily_report");
  });
});
