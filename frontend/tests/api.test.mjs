// How the page words the answers of the API, with fetch replaced by a stub.
import test from "node:test";
import assert from "node:assert/strict";
import { explain, predict } from "../src/lib/api.js";

const answer = (status, body) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (body === undefined) throw new Error("no JSON");
    return body;
  }
});

test("a limit set by the server is shown in the server's own words", async () => {
  globalThis.fetch = answer(400, { error: "too_many_molecules", detail: "Send at most 100 molecules at a time." });
  await assert.rejects(predict(["C"]), { message: "Send at most 100 molecules at a time.", status: 400 });

  globalThis.fetch = answer(400, { error: "smiles_too_long", detail: "A SMILES string can have at most 1000 characters." });
  await assert.rejects(explain("C"), { message: "A SMILES string can have at most 1000 characters." });
});

test("an error with no JSON in it means the service is not running", async () => {
  globalThis.fetch = answer(500, undefined);
  await assert.rejects(predict(["C"]), { code: "offline" });
  await assert.rejects(explain("C"), { code: "offline" });
});

test("a failure the page has no wording for still shows its HTTP status", async () => {
  globalThis.fetch = answer(418, { error: "teapot" });
  await assert.rejects(predict(["C"]), { message: "Prediction failed (HTTP 418)." });
});
