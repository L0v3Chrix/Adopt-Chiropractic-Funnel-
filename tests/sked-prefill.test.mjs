import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  SKED_USER_STORAGE_KEY,
  buildSkedUserPayload,
  handleSkedUserRequest,
  loadSkedUser,
  saveSkedUser,
} from "../src/sked-prefill.js";

describe("SKED contact prefill", () => {
  it("maps a saved lead to the field names SKED requests from the parent page", () => {
    assert.deepEqual(
      buildSkedUserPayload({
        full_name: "Jordan Marie Smith",
        email: "jordan@example.com",
        phone: "(555) 123-4567",
        date_of_birth: "1988-04-12",
      }),
      {
        first_name: "Jordan",
        last_name: "Marie Smith",
        email: "jordan@example.com",
        phone: "(555) 123-4567",
        birthday: "1988-04-12",
      }
    );
  });

  it("saves and loads SKED user data from browser storage", () => {
    const saved = new Map();
    const storage = {
      getItem: (key) => saved.get(key) || null,
      setItem: (key, value) => saved.set(key, value),
    };

    const user = saveSkedUser(
      {
        full_name: "Jordan Smith",
        email: "jordan@example.com",
        phone: "5551234567",
      },
      storage
    );

    assert.equal(saved.has(SKED_USER_STORAGE_KEY), true);
    assert.deepEqual(loadSkedUser(storage), user);
  });

  it("answers trusted SKED get-user messages with saved contact information", () => {
    const messages = [];
    const storage = {
      getItem: () =>
        JSON.stringify({
          first_name: "Jordan",
          last_name: "Smith",
          email: "jordan@example.com",
          phone: "5551234567",
          birthday: "",
        }),
    };

    const didHandle = handleSkedUserRequest(
      {
        origin: "https://portal.sked.life",
        data: JSON.stringify({ actionType: "get-user" }),
        source: {
          postMessage: (message, targetOrigin) => messages.push({ message, targetOrigin }),
        },
      },
      { storage }
    );

    assert.equal(didHandle, true);
    assert.deepEqual(messages, [
      {
        message: JSON.stringify({
          first_name: "Jordan",
          last_name: "Smith",
          email: "jordan@example.com",
          phone: "5551234567",
          birthday: "",
        }),
        targetOrigin: "https://portal.sked.life",
      },
    ]);
  });

  it("does not answer untrusted get-user messages", () => {
    const didHandle = handleSkedUserRequest(
      {
        origin: "https://example.com",
        data: JSON.stringify({ actionType: "get-user" }),
        source: {
          postMessage: () => {
            throw new Error("should not post");
          },
        },
      },
      {
        storage: {
          getItem: () => JSON.stringify({ first_name: "Jordan" }),
        },
      }
    );

    assert.equal(didHandle, false);
  });

  it("wires the form submit and booking page to the prefill bridge", async () => {
    const appJs = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
    const bookingJs = await readFile(new URL("../src/booking.js", import.meta.url), "utf8");

    assert.match(appJs, /saveSkedUser\(payload\)/);
    assert.match(bookingJs, /handleSkedUserRequest\(event\)/);
  });
});
