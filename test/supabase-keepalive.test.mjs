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

test("keep-alive prefers a publishable key and sends it without bearer authorization", async () => {
  let requestedOptions;
  await queryPublishedEvents({
    supabaseUrl: "https://example.supabase.co/",
    publishableKey: "sb_publishable_test-key",
    anonKey: "legacy-anon-key",
    fetchImpl: async (_url, options) => {
      requestedOptions = options;
      return new Response("[]", { status: 200 });
    },
  });

  assert.equal(requestedOptions.headers.apikey, "sb_publishable_test-key");
  assert.equal(Object.hasOwn(requestedOptions.headers, "authorization"), false);
});

test("keep-alive falls back to the legacy anon key when no publishable key is configured", async () => {
  let requestedOptions;
  await queryPublishedEvents({
    supabaseUrl: "https://example.supabase.co/",
    anonKey: "legacy-anon-key",
    fetchImpl: async (_url, options) => {
      requestedOptions = options;
      return new Response("[]", { status: 200 });
    },
  });

  assert.equal(requestedOptions.headers.apikey, "legacy-anon-key");
  assert.equal(requestedOptions.headers.authorization, "Bearer legacy-anon-key");
});

test("keep-alive recognizes a publishable key supplied through the legacy variable", async () => {
  let requestedOptions;
  await queryPublishedEvents({
    supabaseUrl: "https://example.supabase.co/",
    anonKey: "sb_publishable_legacy-variable-key",
    fetchImpl: async (_url, options) => {
      requestedOptions = options;
      return new Response("[]", { status: 200 });
    },
  });

  assert.equal(requestedOptions.headers.apikey, "sb_publishable_legacy-variable-key");
  assert.equal(Object.hasOwn(requestedOptions.headers, "authorization"), false);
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
