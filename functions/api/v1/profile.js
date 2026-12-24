import {
  authenticatedUser,
  jsonResponse,
  logServerError,
  memberProfile,
  readJsonBody,
  sameOriginJsonRequest,
  serverError,
  supabasePublicConfig,
} from "../../_shared.js";

function authRequired() {
  return jsonResponse({ error: "authentication_required" }, 401);
}

async function currentUser(request, env, scope) {
  try {
    const user = await authenticatedUser(request, env);
    return user ? { user } : { response: authRequired() };
  } catch (error) {
    logServerError(`${scope}_auth`, error);
    return { response: serverError() };
  }
}

export async function onRequestGet({ request, env }) {
  const auth = await currentUser(request, env, "profile_read");
  if (auth.response) return auth.response;

  try {
    const profile = await memberProfile(env, auth.user.id);
    if (!profile) return jsonResponse({ error: "account_setup_incomplete" }, 409);
    return jsonResponse({
      profile,
      email: typeof auth.user.email === "string" ? auth.user.email : "",
      emailVerified: Boolean(auth.user.email_confirmed_at),
    });
  } catch (error) {
    logServerError("profile_read", error);
    return serverError();
  }
}

function validDisplayName(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).length !== 1 || typeof body.display_name !== "string") return null;
  const displayName = body.display_name.trim();
  const length = Array.from(displayName).length;
  if (length < 1 || length > 100 || /[\u0000-\u001f\u007f]/u.test(displayName)) return null;
  return displayName;
}

export async function onRequestPatch({ request, env }) {
  if (!sameOriginJsonRequest(request)) return jsonResponse({ error: "same_origin_required" }, 403);
  const auth = await currentUser(request, env, "profile_update");
  if (auth.response) return auth.response;
  if (!auth.user.email_confirmed_at) return jsonResponse({ error: "email_verification_required" }, 403);

  let displayName;
  try {
    displayName = validDisplayName(await readJsonBody(request, 2048));
  } catch {
    displayName = null;
  }
  if (!displayName) return jsonResponse({ error: "validation_failed" }, 422);

  try {
    const config = supabasePublicConfig(env);
    const endpoint = new URL("/rest/v1/member_profiles", config.origin);
    endpoint.searchParams.set("user_id", `eq.${auth.user.id}`);
    endpoint.searchParams.set("select", "user_id,display_name,role,approval_status,created_at");
    const response = await fetch(endpoint, {
      method: "PATCH",
      headers: {
        apikey: config.key,
        authorization: request.headers.get("authorization"),
        "content-type": "application/json",
        prefer: "return=representation",
      },
      body: JSON.stringify({ display_name: displayName }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401) return authRequired();
    if (!response.ok) {
      const error = new Error("Supabase profile update failed.");
      error.upstreamStatus = response.status;
      throw error;
    }
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("Invalid Supabase response.");
    if (rows.length !== 1) return jsonResponse({ error: "account_setup_incomplete" }, 409);
    return jsonResponse({ profile: rows[0] });
  } catch (error) {
    logServerError("profile_update", error);
    return serverError();
  }
}
