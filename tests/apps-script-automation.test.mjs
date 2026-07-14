import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import vm from "node:vm";

describe("Google Sheets automation script", () => {
  it("defines multi-tab source-of-truth sheets and follow-up triggers", async () => {
    const script = await readFile(new URL("../apps-script/Code.js", import.meta.url), "utf8");
    const manifest = await readFile(new URL("../apps-script/appsscript.json", import.meta.url), "utf8");

    for (const name of ["Leads", "Appointments", "Call Attempts", "Status Events", "Alert Log", "Daily Reports"]) {
      assert.match(script, new RegExp(name));
    }

    assert.match(script, /processUnbookedLeadAlerts/);
    assert.match(script, /sendDailyUnbookedReport/);
    assert.match(script, /process_unbooked_alerts/);
    assert.match(script, /send_daily_report/);
    assert.match(script, /PropertiesService\.getScriptProperties\(\)\.getProperty\("AUTOMATION_TOKEN"\)/);
    assert.match(script, /function removeLeadTriggers\(\)/);
    assert.doesNotMatch(script, /ScriptApp\.newTrigger/);
    assert.match(script, /etxchiro@gmail\.com/);
    assert.match(script, /"contact_attempt_count"/);
    assert.match(script, /"unresponsive_at"/);
    assert.match(script, /function recordCallAttempt_\(callAttempt, statusEvent, lead\)/);
    assert.match(script, /contact_attempt_count:\s*lead\.contact_attempt_count/);
    assert.match(script, /unresponsive_at:\s*lead\.unresponsive_at/);
    assert.match(script, /\["booked", "not_interested", "bad_contact", "unresponsive"\]/);
    assert.match(script, /LockService\.getScriptLock\(\)/);
    assert.match(manifest, /America\/Chicago/);
  });

  it("backfills legacy Lead rows and sends the 15-minute alert only once", async () => {
    const script = await readFile(new URL("../apps-script/Code.js", import.meta.url), "utf8");
    const context = createAppsScriptContext({
      sheets: {
        Leads: [
          ["submitted_at", "status", "full_name", "phone", "email", "symptoms", "symptom_duration"],
          [
            "2026-01-01T00:00:00.000Z",
            "unbooked",
            "Jordan Patient",
            "9035550199",
            "jordan@example.com",
            "Neck pain",
            "1 week",
          ],
        ],
      },
    });

    vm.runInNewContext(script, context);
    context.processUnbookedLeadAlerts();
    context.processUnbookedLeadAlerts();

    assert.equal(context.__mail.length, 1);

    const leads = context.__spreadsheet.getSheetByName("Leads").rows;
    const headers = leads[0];
    const leadIdIndex = headers.indexOf("lead_id");
    const alertSentIndex = headers.indexOf("alert_15_sent_at");

    assert.notEqual(leadIdIndex, -1);
    assert.notEqual(alertSentIndex, -1);
    assert.match(leads[1][leadIdIndex], /^uuid-/);
    assert.match(leads[1][alertSentIndex], /^\d{4}-\d{2}-\d{2}T/);
  });

  it("cleans up legacy Apps Script time triggers without creating new schedulers", async () => {
    const script = await readFile(new URL("../apps-script/Code.js", import.meta.url), "utf8");
    const context = createAppsScriptContext();

    vm.runInNewContext(script, context);
    context.installLeadTriggers();

    assert.deepEqual(context.__deletedTriggers, ["processUnbookedLeadAlerts", "sendDailyUnbookedReport"]);
    assert.deepEqual(context.__createdTriggers, []);
  });

  it("does not resend the new-lead email when an upsert retries the same lead id", async () => {
    const script = await readFile(new URL("../apps-script/Code.js", import.meta.url), "utf8");
    const context = createAppsScriptContext({
      sheets: {
        Leads: [
          ["lead_id", "submitted_at", "status", "full_name", "phone", "email", "alert_15_sent_at", "updated_at"],
        ],
      },
    });
    const event = {
      postData: {
        contents: JSON.stringify({
          action: "upsert_lead",
          lead: {
            id: "lead_fixed",
            submitted_at: "2026-06-26T01:00:00.000Z",
            full_name: "Retry Patient",
            phone: "9035550199",
            email: "retry@example.com",
          },
        }),
      },
    };

    vm.runInNewContext(script, context);
    context.doPost(event);
    context.doPost(event);

    assert.equal(context.__mail.length, 1);
  });

  it("returns production diagnostics for trigger cleanup and lead marker health", async () => {
    const script = await readFile(new URL("../apps-script/Code.js", import.meta.url), "utf8");
    const context = createAppsScriptContext({
      sheets: {
        Leads: [
          ["submitted_at", "status", "full_name", "phone", "email", "symptoms", "symptom_duration"],
          [
            "2026-01-01T00:00:00.000Z",
            "unbooked",
            "Diagnostic Patient",
            "9035550199",
            "diagnostic@example.com",
            "Back pain",
            "2 weeks",
          ],
        ],
      },
    });

    vm.runInNewContext(script, context);
    const diagnostics = context.getLeadAutomationDiagnostics();

    assert.equal(diagnostics.service, "adopt-lead-followup");
    assert.equal(diagnostics.lead_count, 1);
    assert.equal(diagnostics.unbooked_count, 1);
    assert.equal(diagnostics.missing_lead_id_count, 0);
    assert.equal(diagnostics.pending_15_min_alert_count, 1);
    assert.deepEqual(diagnostics.triggers, ["processUnbookedLeadAlerts", "sendDailyUnbookedReport"]);
    assert.equal(diagnostics.legacy_trigger_count, 2);
  });
});

function createAppsScriptContext({ sheets = {} } = {}) {
  const spreadsheet = new FakeSpreadsheet(sheets);
  const mail = [];
  const deletedTriggers = [];
  const createdTriggers = [];
  let uuidCounter = 0;

  const oldTriggers = ["processUnbookedLeadAlerts", "sendDailyUnbookedReport"].map((handler) => ({
    getHandlerFunction: () => handler,
  }));

  return {
    __spreadsheet: spreadsheet,
    __mail: mail,
    __deletedTriggers: deletedTriggers,
    __createdTriggers: createdTriggers,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
    },
    MailApp: {
      sendEmail: (message) => mail.push(message),
    },
    ScriptApp: {
      getProjectTriggers: () => oldTriggers,
      deleteTrigger: (trigger) => deletedTriggers.push(trigger.getHandlerFunction()),
      newTrigger: (handler) => ({
        timeBased() {
          return this;
        },
        everyMinutes(minutes) {
          this.minutes = minutes;
          return this;
        },
        atHour(hour) {
          this.hour = hour;
          return this;
        },
        nearMinute(minute) {
          this.minute = minute;
          return this;
        },
        everyDays(days) {
          this.days = days;
          return this;
        },
        create() {
          createdTriggers.push({ handler, minutes: this.minutes, hour: this.hour, minute: this.minute, days: this.days });
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {},
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => "token",
      }),
    },
    Utilities: {
      getUuid: () => `uuid-${++uuidCounter}`,
      formatDate: (date) => date.toISOString().slice(0, 10),
    },
    Session: {
      getScriptTimeZone: () => "America/Chicago",
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (body) => ({
        body,
        setMimeType(mimeType) {
          this.mimeType = mimeType;
          return this;
        },
      }),
    },
  };
}

class FakeSpreadsheet {
  constructor(sheets) {
    this.sheets = new Map(
      Object.entries(sheets).map(([name, rows]) => [name, new FakeSheet(name, rows)])
    );
  }

  getSheetByName(name) {
    return this.sheets.get(name) || null;
  }

  insertSheet(name) {
    const sheet = new FakeSheet(name);
    this.sheets.set(name, sheet);
    return sheet;
  }
}

class FakeSheet {
  constructor(name, rows = []) {
    this.name = name;
    this.rows = rows.map((row) => [...row]);
  }

  getLastRow() {
    return this.rows.length;
  }

  appendRow(row) {
    this.rows.push([...row]);
  }

  setFrozenRows() {}

  autoResizeColumns() {}

  getRange(row, column, rowCount = 1, columnCount = 1) {
    return new FakeRange(this, row, column, rowCount, columnCount);
  }

  getDataRange() {
    return {
      getValues: () => this.rows.map((row) => [...row]),
    };
  }
}

class FakeRange {
  constructor(sheet, row, column, rowCount, columnCount) {
    this.sheet = sheet;
    this.row = row;
    this.column = column;
    this.rowCount = rowCount;
    this.columnCount = columnCount;
  }

  setFontWeight() {
    return this;
  }

  setValue(value) {
    ensureCell(this.sheet.rows, this.row - 1, this.column - 1);
    this.sheet.rows[this.row - 1][this.column - 1] = value;
    return this;
  }
}

function ensureCell(rows, rowIndex, columnIndex) {
  while (rows.length <= rowIndex) rows.push([]);
  while (rows[rowIndex].length <= columnIndex) rows[rowIndex].push("");
}
