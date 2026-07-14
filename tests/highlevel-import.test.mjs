import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildImportSummary,
  normalizeHighLevelContact,
  normalizeHighLevelExport,
} from "../api/_lib/highlevel-import.js";

const baseContact = {
  id: "QdmaIBpSKWW50qvT1GYs",
  firstName: "andrew",
  lastName: "glasser",
  name: "andrew glasser",
  email: "andrew@example.com",
  phone: "+19033689989",
  createdAt: 1778505454539,
  updatedAt: 1778505456425,
  source: "PM Survey Form ",
  tags: ["chiropractic", "social ad"],
  appointments_found: false,
  all_fields: {
    id: "QdmaIBpSKWW50qvT1GYs",
    contactName: "andrew glasser",
    firstNameRaw: "Andrew",
    lastNameRaw: "Glasser",
    email: "andrew@example.com",
    phone: "+19033689989",
    dateAdded: 1778505454539,
    dateUpdated: 1778505456425,
    dateOfBirth: 624585600000,
    source: "PM Survey Form ",
    tags: ["chiropractic", "social ad"],
    attributions: [
      {
        pageUrl: "https://chiropractorinlongview.info/new_patient?utm_source=facebook&utm_campaign=47voucher&fbclid=abc123",
        referrer: "https://facebook.com",
        utmSessionSource: "Social media",
        medium: "survey",
      },
    ],
    customFields: {
      "Who are you filling this out for? ": {
        fieldValueString: "Myself",
      },
      "How long have you been experiencing these symptoms?": {
        fieldValueString: "More than 3 months",
      },
      "What symptoms are you experiencing?": {
        fieldValueString: "Neck pain or stiffness",
      },
    },
  },
};

describe("HighLevel contact import", () => {
  it("normalizes a no-appointment HighLevel contact into the existing lead queue shape", () => {
    const lead = normalizeHighLevelContact(baseContact);

    assert.equal(lead.id, "QdmaIBpSKWW50qvT1GYs");
    assert.equal(lead.full_name, "andrew glasser");
    assert.equal(lead.phone, "9033689989");
    assert.equal(lead.email, "andrew@example.com");
    assert.equal(lead.status, "unbooked");
    assert.equal(lead.offer, "47 Voucher");
    assert.equal(lead.page, "highlevel_import");
    assert.equal(lead.claimant, "Myself");
    assert.equal(lead.symptoms, "Neck pain or stiffness");
    assert.equal(lead.symptom_duration, "More than 3 months");
    assert.equal(lead.utm_source, "Social media");
    assert.equal(lead.utm_medium, "survey");
    assert.equal(lead.fbclid, "abc123");
    assert.equal(lead.source_payload.import_source, "highlevel_no_appointments_last30d");
    assert.deepEqual(lead.source_payload.highlevel_contact, baseContact);
  });

  it("normalizes the export and reports skipped contacts that already have appointments", () => {
    const exportPayload = {
      export_meta: { included_count: 1 },
      field_catalog: [{ field_key: "email" }],
      contacts: [
        baseContact,
        {
          ...baseContact,
          id: "has_appointment",
          appointments_found: true,
        },
      ],
    };

    const normalized = normalizeHighLevelExport(exportPayload);

    assert.equal(normalized.leads.length, 1);
    assert.equal(normalized.skipped.length, 1);
    assert.equal(normalized.skipped[0].reason, "appointments_found");
    assert.equal(normalized.meta.included_count, 1);
    assert.equal(normalized.fieldCatalog.length, 1);
  });

  it("builds an import summary without exposing contact details", () => {
    const summary = buildImportSummary({
      attempted: 2,
      imported: 2,
      failed: 0,
      dryRun: false,
      endpoint: "https://new.chiropractorinlongview.com/api/leads",
    });

    assert.deepEqual(summary, {
      attempted: 2,
      imported: 2,
      failed: 0,
      dryRun: false,
      endpoint: "https://new.chiropractorinlongview.com/api/leads",
    });
  });
});
