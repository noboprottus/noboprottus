import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet as getEvents } from "../functions/api/v1/events.js";
import { onRequestGet as getGallery } from "../functions/api/v1/gallery.js";
import { onRequestPost as postContact } from "../functions/api/v1/contact.js";
import { logServerError } from "../functions/_shared.js";

const baseEnv = {
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test-signature",
  CONTACT_RATE_LIMIT_HMAC_KEY: "contact-rate-limit-test-secret-32-bytes-minimum",
  TURNSTILE_SECRET_KEY: "turnstile-test-secret",
  TURNSTILE_HOSTNAME: "noboprottus.devs.surf",
  CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) },
};
const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = originalFetch;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("server diagnostics log stable codes without error messages", () => {
  const originalConsoleError = console.error;
  const entries = [];
  console.error = (...args) => entries.push(args.join(" "));
  try {
    logServerError("events", new Error("Missing Supabase server configuration."));
    logServerError("gallery", new Error("secret-token-or-user-data"));
    logServerError("contact", new TypeError("private upstream details"));
    logServerError("contact_rate_limit", new Error("Missing contact rate-limit HMAC secret."));
  } finally {
    console.error = originalConsoleError;
  }

  assert.deepEqual(entries, [
    "backend_failure scope=events code=supabase_config_missing",
    "backend_failure scope=gallery code=unexpected_failure",
    "backend_failure scope=contact code=network_or_response_error",
    "backend_failure scope=contact_rate_limit code=rate_limit_hmac_secret_missing",
  ]);
  assert.doesNotMatch(entries.join(" "), /secret-token-or-user-data|private upstream details/);
});

function contactRequest(overrides = {}) {
  return new Request("https://noboprottus.devs.surf/api/v1/contact", {
    method: "POST",
    headers: {
      origin: "https://noboprottus.devs.surf",
      "content-type": "application/json",
      "cf-connecting-ip": "192.0.2.9",
    },
    body: JSON.stringify({
      name: "Amina",
      email: "amina@example.org",
      phone: null,
      subject: "Question",
      message: "Please share the confirmed details.",
      locale: "en",
      turnstile_token: "valid-token",
      website: "",
      ...overrides,
    }),
  });
}

function contactContext(request, env = baseEnv) {
  return { request, env };
}

test("events returns only the published projection and a short public cache", async () => {
  let requestedUrl;
  globalThis.fetch = async (url, init) => {
    requestedUrl = new URL(url);
    assert.equal(init.headers.authorization, `Bearer ${baseEnv.SUPABASE_SERVICE_ROLE_KEY}`);
    return Response.json([{
      id: "event-1",
      title_en: "Confirmed event",
      title_bn: "নিশ্চিত অনুষ্ঠান",
      summary_en: "Details",
      summary_bn: "বিবরণ",
      starts_at: "2026-12-21T10:00:00+06:00",
      timezone: "Asia/Dhaka",
      ends_at: null,
      location_en: null,
      location_bn: null,
    }]);
  };

  const response = await getEvents({ env: baseEnv });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "public, max-age=60, s-maxage=60");
  assert.equal(requestedUrl.searchParams.get("status"), "eq.published");
  assert.match(requestedUrl.searchParams.get("select"), /title_en,title_bn/);
  assert.deepEqual(await response.json(), {
    items: [{
      id: "event-1",
      title: { en: "Confirmed event", bn: "নিশ্চিত অনুষ্ঠান" },
      summary: { en: "Details", bn: "বিবরণ" },
      starts_at: "2026-12-21T10:00:00+06:00",
      timezone: "Asia/Dhaka",
    }],
  });
});

test("events use the Supabase secret key without an Authorization header", async () => {
  let requestedHeaders;
  globalThis.fetch = async (_url, init) => {
    requestedHeaders = init.headers;
    return Response.json([]);
  };

  const env = { ...baseEnv, SUPABASE_SECRET_KEY: "sb_secret_test_key" };
  const response = await getEvents({ env });
  assert.equal(response.status, 200);
  assert.equal(requestedHeaders.apikey, "sb_secret_test_key");
  assert.equal(requestedHeaders.authorization, undefined);
});

test("a secret key in the legacy env var still omits the Authorization header", async () => {
  let requestedHeaders;
  globalThis.fetch = async (_url, init) => {
    requestedHeaders = init.headers;
    return Response.json([]);
  };

  const env = { ...baseEnv, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_legacy_env_test_key" };
  const response = await getEvents({ env });
  assert.equal(response.status, 200);
  assert.equal(requestedHeaders.apikey, "sb_secret_legacy_env_test_key");
  assert.equal(requestedHeaders.authorization, undefined);
});

test("empty public content remains an empty list", async () => {
  globalThis.fetch = async () => Response.json([]);
  const [events, gallery] = await Promise.all([
    getEvents({ env: baseEnv }),
    getGallery({ env: baseEnv }),
  ]);
  assert.deepEqual(await events.json(), { items: [] });
  assert.deepEqual(await gallery.json(), { items: [] });
});

test("gallery returns absolute Supabase Storage URLs and bilingual text", async () => {
  globalThis.fetch = async () => Response.json([{
    id: "photo-1",
    storage_path: "approved/event photo.webp",
    alt_en: "Group activity",
    alt_bn: "দলীয় কার্যক্রম",
    caption_en: "A confirmed activity",
    caption_bn: null,
  }]);
  const response = await getGallery({ env: baseEnv });
  assert.deepEqual(await response.json(), {
    items: [{
      id: "photo-1",
      url: "https://project-ref.supabase.co/storage/v1/object/public/noboprottus-gallery/approved/event%20photo.webp",
      alt: { en: "Group activity", bn: "দলীয় কার্যক্রম" },
      caption: { en: "A confirmed activity", bn: null },
    }],
  });
});

test("public content failures do not reveal upstream details", async () => {
  globalThis.fetch = async () => new Response("sensitive upstream details", { status: 503 });
  const originalConsoleError = console.error;
  const entries = [];
  console.error = (...args) => entries.push(args.join(" "));
  let response;
  try {
    response = await getEvents({ env: baseEnv });
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "server_error" });
  assert.deepEqual(entries, ["backend_failure scope=events code=supabase_query_failed upstream_status=503"]);
  assert.doesNotMatch(entries.join(" "), /sensitive upstream details/);
});

test("contact verifies Turnstile before inserting and returns no submitted data", async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.hostname === "challenges.cloudflare.com") {
      const form = new URLSearchParams(init.body);
      assert.equal(form.get("secret"), "turnstile-test-secret");
      assert.equal(form.get("response"), "valid-token");
      return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
    }
    assert.equal(target.pathname, "/rest/v1/contact_messages");
    assert.equal(init.method, "POST");
    assert.equal(init.headers.prefer, "return=minimal");
    assert.equal(init.headers.authorization, `Bearer ${baseEnv.SUPABASE_SERVICE_ROLE_KEY}`);
    assert.deepEqual(JSON.parse(init.body), {
      name: "Amina",
      email: "amina@example.org",
      phone: null,
      subject: "Question",
      message: "Please share the confirmed details.",
      locale: "en",
    });
    return new Response(null, { status: 201 });
  };

  const response = await postContact(contactContext(contactRequest()));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 2);
});

test("contact uses the Supabase secret key without an Authorization header", async () => {
  let insertedHeaders;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).hostname === "challenges.cloudflare.com") {
      return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
    }
    insertedHeaders = init.headers;
    return new Response(null, { status: 201 });
  };

  const env = { ...baseEnv, SUPABASE_SECRET_KEY: "sb_secret_test_key" };
  const response = await postContact(contactContext(contactRequest(), env));
  assert.equal(response.status, 201);
  assert.equal(insertedHeaders.apikey, "sb_secret_test_key");
  assert.equal(insertedHeaders.authorization, undefined);
});

test("contact rejects invalid bounds without calling external services", async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
  };
  const response = await postContact(contactContext(contactRequest({ subject: "x".repeat(151) })));
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), { error: "validation_failed" });
  assert.equal(called, false);
});

test("contact accepts the documented upper bounds without truncating fields", async () => {
  let inserted;
  globalThis.fetch = async (url, init) => {
    if (new URL(url).hostname === "challenges.cloudflare.com") {
      return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
    }
    inserted = JSON.parse(init.body);
    return new Response(null, { status: 201 });
  };
  const longEmail = `a@${"b".repeat(250)}.c`;
  const input = {
    name: "N".repeat(100),
    email: longEmail,
    phone: "+1 (555) 123-4567",
    subject: "S".repeat(150),
    message: "M".repeat(2000),
    locale: "bn",
  };
  const response = await postContact(contactContext(contactRequest(input)));
  assert.equal(response.status, 201);
  assert.equal(inserted.name.length, 100);
  assert.equal(inserted.email.length, 254);
  assert.equal(inserted.phone, "+1 (555) 123-4567");
  assert.equal(inserted.subject.length, 150);
  assert.equal(inserted.message.length, 2000);
  assert.equal(inserted.locale, "bn");
});

test("contact rejects all documented field-boundary failures", async (suite) => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
  };
  const invalidInputs = [
    ["empty name", { name: " " }],
    ["long name", { name: "N".repeat(101) }],
    ["invalid email", { email: "not-an-email" }],
    ["long email", { email: `a@${"b".repeat(251)}.c` }],
    ["short phone", { phone: "1234" }],
    ["invalid phone", { phone: "555-CALL-ME" }],
    ["long phone", { phone: "1".repeat(41) }],
    ["empty subject", { subject: " " }],
    ["long subject", { subject: "S".repeat(151) }],
    ["empty message", { message: " " }],
    ["long message", { message: "M".repeat(2001) }],
    ["invalid locale", { locale: "fr" }],
    ["missing token", { turnstile_token: "" }],
    ["long token", { turnstile_token: "T".repeat(2049) }],
    ["long honeypot", { website: "W".repeat(201) }],
  ];
  for (const [label, overrides] of invalidInputs) {
    await suite.test(label, async () => {
      const response = await postContact(contactContext(contactRequest(overrides)));
      assert.equal(response.status, 422);
      assert.deepEqual(await response.json(), { error: "validation_failed" });
    });
  }
  assert.equal(called, false);
});

test("contact rejects malformed or oversized JSON bodies", async (suite) => {
  const requests = [
    ["malformed JSON", "{"],
    ["oversized JSON", JSON.stringify({ padding: "X".repeat(9000) })],
  ];
  for (const [label, body] of requests) {
    await suite.test(label, async () => {
      const request = new Request("https://noboprottus.devs.surf/api/v1/contact", {
        method: "POST",
        headers: {
          origin: "https://noboprottus.devs.surf",
          "content-type": "application/json",
          "cf-connecting-ip": "192.0.2.9",
        },
        body,
      });
      const response = await postContact(contactContext(request));
      assert.equal(response.status, 422);
      assert.deepEqual(await response.json(), { error: "validation_failed" });
    });
  }
});

test("contact rejects a filled honeypot", async () => {
  globalThis.fetch = async () => {
    throw new Error("Must not be called for honeypot submissions.");
  };
  const response = await postContact(contactContext(contactRequest({ website: "bot content" })));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "spam_check_failed" });
});

test("Pages contact requests use a private Supabase-backed limiter when no Worker binding exists", async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push(target.pathname);
    if (target.pathname === "/rest/v1/rpc/consume_contact_rate_limit") {
      assert.equal(init.method, "POST");
      assert.equal(init.headers.authorization, `Bearer ${baseEnv.SUPABASE_SERVICE_ROLE_KEY}`);
      const { p_client_hash: clientHash } = JSON.parse(init.body);
      assert.match(clientHash, /^[0-9a-f]{64}$/u);
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(baseEnv.CONTACT_RATE_LIMIT_HMAC_KEY),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("192.0.2.9")));
      assert.equal(clientHash, Array.from(expected, (byte) => byte.toString(16).padStart(2, "0")).join(""));
      return Response.json(true);
    }
    if (target.hostname === "challenges.cloudflare.com") {
      return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
    }
    assert.equal(target.pathname, "/rest/v1/contact_messages");
    return new Response(null, { status: 201 });
  };
  const env = { ...baseEnv };
  delete env.CONTACT_RATE_LIMIT;
  const response = await postContact(contactContext(contactRequest(), env));
  assert.equal(response.status, 201);
  assert.deepEqual(calls, [
    "/rest/v1/rpc/consume_contact_rate_limit",
    "/turnstile/v0/siteverify",
    "/rest/v1/contact_messages",
  ]);
});

test("Supabase-backed contact rate limiting blocks before Turnstile or insert", async () => {
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(new URL(url).pathname);
    return Response.json(false);
  };
  const env = { ...baseEnv };
  delete env.CONTACT_RATE_LIMIT;
  const response = await postContact(contactContext(contactRequest(), env));
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: "rate_limited" });
  assert.deepEqual(requests, ["/rest/v1/rpc/consume_contact_rate_limit"]);
});

test("Pages contact rate limiting fails closed when its dedicated HMAC secret is absent", async () => {
  globalThis.fetch = async () => {
    throw new Error("No upstream request should happen without the HMAC secret.");
  };
  const env = { ...baseEnv };
  delete env.CONTACT_RATE_LIMIT;
  delete env.CONTACT_RATE_LIMIT_HMAC_KEY;
  const response = await postContact(contactContext(contactRequest(), env));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "server_error" });
});

test("contact rejects a Turnstile token that did not verify", async () => {
  globalThis.fetch = async () => Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] });
  const response = await postContact(contactContext(contactRequest()));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "spam_check_failed" });
});

test("contact rejects a valid Turnstile token for another hostname", async () => {
  globalThis.fetch = async () => Response.json({ success: true, hostname: "other.example" });
  const response = await postContact(contactContext(contactRequest()));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "spam_check_failed" });
});

test("Turnstile service failures stay server errors", async () => {
  globalThis.fetch = async () => new Response("upstream offline", { status: 503 });
  const response = await postContact(contactContext(contactRequest()));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "server_error" });
});

test("contact fails closed when the rate limiter rejects a client", async () => {
  globalThis.fetch = async () => {
    throw new Error("Must not be called for a rate-limited request.");
  };
  const env = { ...baseEnv, CONTACT_RATE_LIMIT: { limit: async () => ({ success: false }) } };
  const response = await postContact(contactContext(contactRequest(), env));
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: "rate_limited" });
});

test("contact does not echo the message when Supabase insert fails", async () => {
  globalThis.fetch = async (url) => {
    if (new URL(url).hostname === "challenges.cloudflare.com") {
      return Response.json({ success: true, hostname: "noboprottus.devs.surf" });
    }
    return new Response("database row details", { status: 500 });
  };
  const response = await postContact(contactContext(contactRequest()));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "server_error" });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("contact requires a same-origin JSON request", async () => {
  const request = new Request("https://noboprottus.devs.surf/api/v1/contact", {
    method: "POST",
    headers: { origin: "https://elsewhere.example", "content-type": "application/json" },
    body: "{}",
  });
  const response = await postContact(contactContext(request));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "spam_check_failed" });
});
