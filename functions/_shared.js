const SUPABASE_TABLES = new Set(["events", "gallery_items"]);
const STORAGE_BUCKET = "noboprottus-gallery";
const PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const SAFE_ERROR_CODES = new Map([
  ["Missing Supabase server configuration.", "supabase_config_missing"],
  ["Invalid Supabase URL configuration.", "supabase_url_invalid"],
  ["Supabase content query failed.", "supabase_query_failed"],
  ["Invalid Supabase response.", "supabase_response_invalid"],
  ["Invalid gallery storage path.", "gallery_path_invalid"],
  ["Supabase contact rate-limit query failed.", "supabase_rate_limit_query_failed"],
  ["Missing contact rate-limit HMAC secret.", "rate_limit_hmac_secret_missing"],
  ["Missing client address binding input.", "client_address_missing"],
  ["Invalid rate limit response.", "rate_limit_response_invalid"],
  ["Missing Turnstile secret.", "turnstile_secret_missing"],
  ["Missing Turnstile hostname.", "turnstile_hostname_missing"],
  ["Turnstile verification service failed.", "turnstile_service_failed"],
  ["Turnstile configuration failed.", "turnstile_config_failed"],
  ["Supabase insert failed.", "supabase_insert_failed"],
  ["Missing Supabase public configuration.", "supabase_public_config_missing"],
  ["Invalid Supabase public configuration.", "supabase_public_config_invalid"],
  ["Supabase authentication query failed.", "supabase_auth_query_failed"],
  ["Supabase member query failed.", "supabase_member_query_failed"],
  ["Supabase member write failed.", "supabase_member_write_failed"],
  ["Supabase administration query failed.", "supabase_admin_query_failed"],
  ["Supabase administration write failed.", "supabase_admin_write_failed"],
  ["Invalid Supabase response.", "supabase_response_invalid"],
]);

export function jsonResponse(payload, status = 200, cacheControl = "no-store") {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      "x-content-type-options": "nosniff",
    },
  });
}

export function serverError() {
  return jsonResponse({ error: "server_error" }, 500);
}

export function logServerError(scope, error) {
  let code = SAFE_ERROR_CODES.get(error instanceof Error ? error.message : "");
  const upstreamStatus = error?.upstreamStatus;
  const statusSuffix = Number.isInteger(upstreamStatus) && upstreamStatus >= 100 && upstreamStatus <= 599
    ? ` upstream_status=${upstreamStatus}`
    : "";
  if (!code && error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") code = "upstream_timeout";
    else if (error.name === "TypeError") code = "network_or_response_error";
    else if (error.name === "SyntaxError") code = "upstream_invalid_json";
  }
  console.error(`backend_failure scope=${scope} code=${code ?? "unexpected_failure"}${statusSuffix}`);
}

export function supabaseConfig(env) {
  if (typeof env?.SUPABASE_URL !== "string") {
    throw new Error("Missing Supabase server configuration.");
  }

  const secretKey = typeof env.SUPABASE_SECRET_KEY === "string" ? env.SUPABASE_SECRET_KEY : "";
  const serviceRoleKey = typeof env.SUPABASE_SERVICE_ROLE_KEY === "string" ? env.SUPABASE_SERVICE_ROLE_KEY : "";
  const key = secretKey || serviceRoleKey;
  if (!key) throw new Error("Missing Supabase server configuration.");

  const base = new URL(env.SUPABASE_URL);
  if (base.protocol !== "https:" || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("Invalid Supabase URL configuration.");
  }
  return {
    origin: base.origin,
    key,
    legacyJwt: !key.startsWith("sb_secret_"),
  };
}

export function supabaseAuthHeaders(config) {
  const headers = { apikey: config.key };
  if (config.legacyJwt) headers.authorization = `Bearer ${config.key}`;
  return headers;
}

export function supabasePublicConfig(env) {
  const url = typeof env?.SUPABASE_URL === "string" ? env.SUPABASE_URL : "";
  const key = typeof env?.SUPABASE_PUBLISHABLE_KEY === "string"
    ? env.SUPABASE_PUBLISHABLE_KEY
    : typeof env?.SUPABASE_ANON_KEY === "string"
      ? env.SUPABASE_ANON_KEY
      : "";
  if (!url || !isSafePublicSupabaseKey(key)) throw new Error("Missing Supabase public configuration.");

  let base;
  try {
    base = new URL(url);
  } catch {
    throw new Error("Invalid Supabase public configuration.");
  }
  if (base.protocol !== "https:" || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("Invalid Supabase public configuration.");
  }
  return { origin: base.origin, url: base.origin, key };
}

export function publicRuntimeConfig(env) {
  let supabaseUrl = "";
  let publishableKey = "";
  try {
    const config = supabasePublicConfig(env);
    supabaseUrl = config.url;
    publishableKey = config.key;
  } catch {
    const rawUrl = typeof env?.SUPABASE_URL === "string" ? env.SUPABASE_URL : "";
    try {
      const url = new URL(rawUrl);
      if (url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) {
        supabaseUrl = url.origin;
      }
    } catch {
      // A blank public URL keeps the static auth UI in its safe setup state.
    }
  }
  return {
    supabaseUrl,
    publishableKey,
    turnstileSiteKey: typeof env.TURNSTILE_SITE_KEY === "string" && env.TURNSTILE_SITE_KEY !== env.TURNSTILE_SECRET_KEY
      ? env.TURNSTILE_SITE_KEY
      : "",
  };
}

function isSafePublicSupabaseKey(key) {
  if (typeof key !== "string" || key.length < 20 || key.length > 4096) return false;
  if (key.startsWith("sb_publishable_")) return true;
  if (key.startsWith("sb_secret_")) return false;
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    const normalized = payload.replace(/-/gu, "+").replace(/_/gu, "/");
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    return JSON.parse(decoded).role === "anon";
  } catch {
    return false;
  }
}

export function sameOriginJsonRequest(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return false;
  return /^application\/json(?:\s*;|$)/iu.test(request.headers.get("content-type") ?? "");
}

export async function readJsonBody(request, maxBytes = 16384) {
  if (!/^application\/json(?:\s*;|$)/iu.test(request.headers.get("content-type") ?? "")) {
    throw new TypeError("Invalid content type.");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength && (!/^\d+$/u.test(declaredLength) || Number(declaredLength) > maxBytes)) {
    throw new TypeError("Request body too large.");
  }
  if (!request.body) throw new TypeError("Missing request body.");

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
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
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

export function bearerToken(request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9._~-]{20,8192})$/u.exec(header);
  return match?.[1] ?? null;
}

export async function authenticatedUser(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  const config = supabasePublicConfig(env);
  const response = await fetch(new URL("/auth/v1/user", config.origin), {
    headers: { apikey: config.key, authorization: `Bearer ${token}`, accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if ([400, 401, 403].includes(response.status)) return null;
  if (!response.ok) {
    const error = new Error("Supabase authentication query failed.");
    error.upstreamStatus = response.status;
    throw error;
  }
  const user = await response.json();
  if (!user || typeof user !== "object" || typeof user.id !== "string") {
    throw new Error("Invalid Supabase response.");
  }
  return user;
}

export function serviceRoleHeaders(env, extra = {}) {
  return { ...supabaseAuthHeaders(supabaseConfig(env)), ...extra };
}

export async function serviceRoleRequest(env, path, init = {}, scope = "member") {
  if (!path.startsWith("/rest/v1/")) throw new Error("Invalid Supabase endpoint.");
  const config = supabaseConfig(env);
  const response = await fetch(new URL(path, config.origin), {
    ...init,
    headers: {
      ...serviceRoleHeaders(env),
      ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const error = new Error(
      scope === "admin"
        ? (init.method === "GET" ? "Supabase administration query failed." : "Supabase administration write failed.")
        : (init.method === "GET" ? "Supabase member query failed." : "Supabase member write failed."),
    );
    error.upstreamStatus = response.status;
    throw error;
  }
  if (response.status === 204 || response.headers.get("content-length") === "0") return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Invalid Supabase response.");
  }
}

export async function memberProfile(env, userId) {
  const endpoint = new URLSearchParams({
    select: "user_id,display_name,role,approval_status,created_at",
    user_id: `eq.${userId}`,
    limit: "1",
  });
  const rows = await serviceRoleRequest(env, `/rest/v1/member_profiles?${endpoint}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("Invalid Supabase response.");
  return rows[0] ?? null;
}

export async function selectPublishedRows(env, table, columns, order, filters = {}) {
  if (!SUPABASE_TABLES.has(table)) throw new Error("Invalid content table.");
  const config = supabaseConfig(env);
  const { origin } = config;
  const endpoint = new URL(`/rest/v1/${table}`, origin);
  endpoint.searchParams.set("select", columns);
  endpoint.searchParams.set("status", "eq.published");
  endpoint.searchParams.set("order", order);
  for (const [column, value] of Object.entries(filters)) {
    if (!/^[a-z_]+$/u.test(column) || typeof value !== "string") throw new Error("Invalid content filter.");
    endpoint.searchParams.set(column, value);
  }

  const response = await fetch(endpoint, {
    headers: {
      ...supabaseAuthHeaders(config),
      accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const error = new Error("Supabase content query failed.");
    error.upstreamStatus = response.status;
    throw error;
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Invalid Supabase response.");
  return rows;
}

export function publicImageUrl(env, storagePath) {
  const { origin } = supabaseConfig(env);
  if (typeof storagePath !== "string" || storagePath.length === 0 || storagePath.length > 1024) {
    throw new Error("Invalid gallery storage path.");
  }

  const segments = storagePath.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error("Invalid gallery storage path.");
  }
  if (/[?#\\\u0000-\u001f\u007f]/u.test(storagePath)) {
    throw new Error("Invalid gallery storage path.");
  }

  const path = segments.map((segment) => encodeURIComponent(segment)).join("/");
  return `${origin}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
}

export { PUBLIC_CACHE_CONTROL };
