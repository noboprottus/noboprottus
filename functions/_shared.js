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
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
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

export async function selectPublishedRows(env, table, columns, order) {
  if (!SUPABASE_TABLES.has(table)) throw new Error("Invalid content table.");
  const config = supabaseConfig(env);
  const { origin } = config;
  const endpoint = new URL(`/rest/v1/${table}`, origin);
  endpoint.searchParams.set("select", columns);
  endpoint.searchParams.set("status", "eq.published");
  endpoint.searchParams.set("order", order);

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
