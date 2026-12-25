import test from "node:test";
import assert from "node:assert/strict";
import { onRequest as notFoundApi } from "../functions/api/v1/[[path]].js";

test("unknown versioned API routes return a JSON 404 for any method", async () => {
  for (const method of ["GET", "POST", "PATCH"]) {
    const response = await notFoundApi({ request: new Request("https://site.test/api/v1/missing/deep", { method }) });
    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type"), /application\/json/u);
    assert.deepEqual(await response.json(), { error: "not_found" });
  }
});
