import assert from "node:assert/strict";
import test from "node:test";
import { queryPublishedEvents } from "../scripts/supabase-keepalive.mjs";

test("keep-alive performs a bounded read of the public events table", async () => {
  let requestedUrl;
  let requestedOptions;
  const result = await queryPublishedEvents({
    supabaseUrl: "https://example.supabase.co/",
    anonKey: "public-anon-key",
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return new Response("[]", { status: 200 });
    },
  });

  assert.equal(result.status, 200);
  assert.equal(requestedUrl.href, "https://example.supabase.co/rest/v1/events?select=id&limit=1");
  assert.equal(requestedOptions.method, "GET");
  assert.equal(requestedOptions.headers.apikey, "public-anon-key");
  assert.equal(requestedOptions.headers.authorization, "Bearer public-anon-key");
  assert.equal(requestedOptions.cache, "no-store");
});

test("keep-alive refuses non-HTTPS endpoints", async () => {
  await assert.rejects(
    queryPublishedEvents({ supabaseUrl: "http://example.supabase.co", anonKey: "public-anon-key" }),
    /valid HTTPS URL/,
  );
});

test("keep-alive errors report the status without echoing response content", async () => {
  await assert.rejects(
    queryPublishedEvents({
      supabaseUrl: "https://example.supabase.co",
      anonKey: "public-anon-key",
      fetchImpl: async () => new Response("private response body", { status: 503 }),
    }),
    (error) => error.message === "Supabase keep-alive failed with HTTP 503." && !error.message.includes("private"),
  );
});
