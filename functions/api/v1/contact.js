import { jsonResponse, logServerError, serverError, supabaseAuthHeaders, supabaseConfig } from "../../_shared.js";

const MAX_BODY_BYTES = 8192;
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const CONFIGURATION_ERROR_CODES = new Set([
  "missing-input-secret",
  "invalid-input-secret",
  "internal-error",
]);

async function readJson(request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/iu.test(contentType)) throw new TypeError("Invalid content type.");

  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_BODY_BYTES) throw new TypeError("Request body too large.");
  if (!request.body) throw new TypeError("Missing request body.");

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new TypeError("Request body too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function validatePayload(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const { name, email, phone: rawPhone, subject, message, locale, turnstile_token: token, website } = value;
  const phone = rawPhone === undefined || rawPhone === null ? "" : rawPhone;
  if (typeof website !== "string" || website.length > 200) return null;
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 100) return null;
  if (typeof email !== "string" || email.length === 0 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) return null;
  if (typeof phone !== "string" || phone.length > 40) return null;
  const normalizedPhone = phone.trim();
  if (normalizedPhone && (normalizedPhone.length < 7 || !/^[+\d().\s-]+$/u.test(normalizedPhone))) return null;
  if (typeof subject !== "string" || subject.trim().length === 0 || subject.length > 150) return null;
  if (typeof message !== "string" || message.trim().length === 0 || message.length > 2000) return null;
  if (locale !== "en" && locale !== "bn") return null;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return null;

  return { name, email, phone: normalizedPhone || null, subject, message, locale, token, honeypotFilled: website.trim().length > 0 };
}

async function checkRateLimit(request, env) {
  const clientIp = request.headers.get("cf-connecting-ip");
  if (!clientIp || clientIp.length > 64) throw new Error("Missing client address binding input.");

  // Keep an optional binding for non-Pages Workers, but Pages production uses
  // the Postgres RPC because Pages Functions do not support rate-limit bindings.
  if (env?.CONTACT_RATE_LIMIT && typeof env.CONTACT_RATE_LIMIT.limit === "function") {
    const result = await env.CONTACT_RATE_LIMIT.limit({ key: `contact:${clientIp}` });
    if (typeof result?.success !== "boolean") throw new Error("Invalid rate limit response.");
    return result.success;
  }

  const config = supabaseConfig(env);
  const hmacSecret = env?.CONTACT_RATE_LIMIT_HMAC_KEY;
  if (typeof hmacSecret !== "string" || hmacSecret.length < 32) {
    throw new Error("Missing contact rate-limit HMAC secret.");
  }
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(hmacSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(clientIp)));
  const clientHash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const response = await fetch(new URL("/rest/v1/rpc/consume_contact_rate_limit", config.origin), {
    method: "POST",
    headers: {
      ...supabaseAuthHeaders(config),
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ p_client_hash: clientHash }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const error = new Error("Supabase contact rate-limit query failed.");
    error.upstreamStatus = response.status;
    throw error;
  }
  const allowed = await response.json();
  if (typeof allowed !== "boolean") throw new Error("Invalid rate limit response.");
  return allowed;
}

async function verifyTurnstile(token, env) {
  if (typeof env?.TURNSTILE_SECRET_KEY !== "string" || env.TURNSTILE_SECRET_KEY.length === 0) {
    throw new Error("Missing Turnstile secret.");
  }
  if (typeof env.TURNSTILE_HOSTNAME !== "string" || env.TURNSTILE_HOSTNAME.length === 0) {
    throw new Error("Missing Turnstile hostname.");
  }

  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  const response = await fetch(SITEVERIFY_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Turnstile verification service failed.");
  const result = await response.json();
  const errors = Array.isArray(result?.["error-codes"]) ? result["error-codes"] : [];
  if (errors.some((code) => CONFIGURATION_ERROR_CODES.has(code))) {
    throw new Error("Turnstile configuration failed.");
  }
  return result?.success === true && result.hostname === env.TURNSTILE_HOSTNAME;
}

async function insertContactMessage(env, message) {
  const config = supabaseConfig(env);
  const response = await fetch(new URL("/rest/v1/contact_messages", config.origin), {
    method: "POST",
    headers: {
      ...supabaseAuthHeaders(config),
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: JSON.stringify({
      name: message.name,
      email: message.email,
      phone: message.phone,
      subject: message.subject,
      message: message.message,
      locale: message.locale,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Supabase insert failed.");
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return jsonResponse({ error: "spam_check_failed" }, 400);
  }

  let allowed;
  try {
    allowed = await checkRateLimit(request, env);
  } catch (error) {
    logServerError("contact_rate_limit", error);
    return serverError();
  }
  if (!allowed) return jsonResponse({ error: "rate_limited" }, 429);

  let payload;
  try {
    payload = validatePayload(await readJson(request));
  } catch {
    payload = null;
  }
  if (!payload) return jsonResponse({ error: "validation_failed" }, 422);
  if (payload.honeypotFilled) return jsonResponse({ error: "spam_check_failed" }, 400);

  let verified;
  try {
    verified = await verifyTurnstile(payload.token, env);
  } catch (error) {
    logServerError("contact_turnstile", error);
    return serverError();
  }
  if (!verified) return jsonResponse({ error: "spam_check_failed" }, 400);

  try {
    await insertContactMessage(env, payload);
  } catch (error) {
    logServerError("contact_insert", error);
    return serverError();
  }
  return jsonResponse({ ok: true }, 201);
}
