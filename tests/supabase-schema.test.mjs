import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("Supabase lead follow-up schema", () => {
  it("defines the lead desk tables and RLS posture", async () => {
    const sql = await readFile(
      new URL("../supabase/migrations/20260610_adopt_lead_followup.sql", import.meta.url),
      "utf8"
    );

    for (const table of ["leads", "appointments", "call_attempts", "status_events", "alert_log", "daily_reports"]) {
      assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
      assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
    }

    assert.match(sql, /status text not null default 'unbooked'/);
    assert.match(sql, /lead_id text not null references public\.leads\(id\)/);
  });

  it("adds contact attempt counts and the unresponsive lead category", async () => {
    const sql = await readFile(
      new URL("../supabase/migrations/20260615_lead_attempt_queue_enhancements.sql", import.meta.url),
      "utf8"
    );

    assert.match(sql, /contact_attempt_count integer not null default 0/);
    assert.match(sql, /unresponsive_at timestamptz/);
    assert.match(sql, /'unresponsive'/);
    assert.match(sql, /from public\.call_attempts/);
    assert.match(sql, /leads_unresponsive_at_idx/);
  });
});
