# Adopt Chiropractic Funnel

Standalone HighLevel replacement for the `$47 Voucher` new-patient funnel.

## Run Locally

```bash
npm test
npm run serve
```

Open `http://localhost:4173`.

## Spreadsheet Capture

Recommended production path: the browser submits to `/api/leads`, which generates a `lead_id`, mirrors the row to Google Sheets, and writes to Supabase when Supabase env vars are configured. Google Sheets remains the audit log; Supabase powers the front-desk app.

1. Create a Google Sheet.
2. Open Extensions -> Apps Script.
3. Paste `apps-script/Code.js`.
4. Deploy as a web app that can receive anonymous POST requests.
5. Put the web app URL in `src/config.js`:

```js
export const FORM_ENDPOINT = "/api/leads";
```

If `FORM_ENDPOINT` is blank, the page stores submissions in `localStorage` for local testing.

## Lead Desk

The front-desk app is hosted at `/admin`.

Required Vercel env vars for the authenticated app:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_ALLOWED_EMAILS` defaults to `etxchiro@gmail.com`
- `SHEET_WEBHOOK_URL` optional; defaults to the current Apps Script endpoint
- `CRON_SECRET` protects Vercel Cron endpoints
- `SHEET_AUTOMATION_TOKEN` lets Vercel Cron call the protected Apps Script alert/report actions

Apply these Supabase migrations to the correct Adopt Chiropractic Supabase project before enabling staff login or deploying dashboard updates:

1. `supabase/migrations/20260610_adopt_lead_followup.sql`
2. `supabase/migrations/20260615_lead_attempt_queue_enhancements.sql`

For the full dashboard release sequence, use `docs/2026-06-15-lead-dashboard-rollout-checklist.md`.

## Lead Follow-Up Automation

The active scheduler is Vercel Cron:

- `/api/cron/unbooked-alerts` runs every minute and asks Apps Script to send 15-minute unbooked lead alerts.
- `/api/cron/daily-report` runs hourly at `:30` and sends the end-of-day report only when the local time in `America/Chicago` is 5 PM.

Apps Script remains the Sheet/email worker. It owns the tabs, alert log, daily report log, and email rendering. Protected actions use `PropertiesService.getScriptProperties().getProperty("AUTOMATION_TOKEN")`; this should match the Vercel `SHEET_AUTOMATION_TOKEN`.

## Public Routes

- `/` is the ad/form page.
- `/booking` is the hosted SKED calendar page.
- `/thank-you` is the first-party appointment thank-you page.
- `/new_patient` and `/appointment-confirmed` are legacy redirect shims.
- `/thankyou` redirects to `/thank-you` for legacy ad or CRM links.

The form redirect and SKED iframe URL live in `src/config.js`:

```js
export const BOOKING_URL = "/booking";
export const SCHEDULING_URL = BOOKING_URL;
export const SKED_EMBED_URL = "https://portal.sked.life/new-patient?key=42d27fc1a5e2abc5f9974882521f5ac8a6fb6b4a4b66d5879952a87f23cc56cf";
export const APPOINTMENT_CONFIRMATION_URL = "/thank-you";
```

Meta Pixel `1530994548821973` loads on all three public pages. The form fires a `Lead` event after a successful lead submission. The SKED iframe message handler fires a `Schedule` event when SKED posts an appointment confirmation. The `/thank-you` page fires a guarded `ThankYouPage` custom event once per browser session.

Server-side Meta Conversions API events are supported for `Lead` and `Schedule` when `META_CAPI_ACCESS_TOKEN` is configured in Vercel. Browser and server events share deterministic event IDs for deduplication. Use `META_TEST_EVENT_CODE` only during Events Manager Test Events validation. The rollout/funding gate lives in `docs/2026-06-16-meta-funnel-funding-gate.md`.

The booking page also answers SKED's `get-user` iframe message. After a successful form submit, the page saves the lead's name, email, phone, and birthday in `sessionStorage`; `/booking` sends those values back to SKED as `first_name`, `last_name`, `email`, `phone`, and `birthday` so the SKED contact form can prefill.

## Notes

- The page preserves the original offer, visual assets, quiz steps, Google-style review section, Google Maps iframe, and footer structure.
- The review cards are local markup, not the old LeadConnector review widget.
- Keep symptom answers marketing-level only. Do not add diagnosis, treatment notes, SOAP notes, or clinical free-text capture to this public spreadsheet path.
