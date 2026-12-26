import {
  authenticatedUser,
  jsonResponse,
  logServerError,
  memberProfile,
  readJsonBody,
  sameOriginJsonRequest,
  serverError,
  serviceRoleRequest,
} from "../../_shared.js";

function invalidSession() {
  return jsonResponse({ error: "authentication_required" }, 401);
}

async function ownApplication(env, userId) {
  const query = new URLSearchParams({
    select: "id,department_interest,whatsapp_number,motivation,status,created_at,reviewed_at",
    user_id: `eq.${userId}`,
    limit: "1",
  });
  const rows = await serviceRoleRequest(env, `/rest/v1/join_applications?${query}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("Invalid Supabase response.");
  return rows[0] ?? null;
}

function validateApplication(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const department = value.department_interest;
  const whatsapp = value.whatsapp_number;
  const motivation = value.motivation;
  if (department !== undefined && (typeof department !== "string" || department.trim().length > 120)) return null;
  if (whatsapp !== undefined && typeof whatsapp !== "string") return null;
  if (typeof motivation !== "string" || motivation.trim().length < 10 || motivation.trim().length > 1500) return null;
  const normalizedWhatsapp = typeof whatsapp === "string" ? whatsapp.trim() : "";
  if (normalizedWhatsapp && (normalizedWhatsapp.length < 7 || normalizedWhatsapp.length > 40 || !/^[+\d().\s-]+$/u.test(normalizedWhatsapp))) return null;
  return {
    department_interest: typeof department === "string" && department.trim() ? department.trim() : null,
    whatsapp_number: normalizedWhatsapp || null,
    motivation: motivation.trim(),
  };
}

async function authenticate(request, env, scope) {
  let user;
  try {
    user = await authenticatedUser(request, env);
  } catch (error) {
    logServerError(scope, error);
    return { response: serverError() };
  }
  if (!user) return { response: invalidSession() };
  if (typeof user.email !== "string" || !user.email_confirmed_at) {
    return { response: jsonResponse({ error: "email_verification_required" }, 403) };
  }
  return { user };
}

export async function onRequestGet({ request, env }) {
  const auth = await authenticate(request, env, "applications_auth");
  if (auth.response) return auth.response;

  try {
    const profile = await memberProfile(env, auth.user.id);
    if (!profile) return jsonResponse({ error: "account_setup_incomplete" }, 409);
    const application = await ownApplication(env, auth.user.id);
    return jsonResponse({ profile, application });
  } catch (error) {
    logServerError("applications_read", error);
    return serverError();
  }
}

export async function onRequestPost({ request, env }) {
  if (!sameOriginJsonRequest(request)) return jsonResponse({ error: "same_origin_required" }, 403);
  const auth = await authenticate(request, env, "applications_auth");
  if (auth.response) return auth.response;

  let application;
  try {
    application = validateApplication(await readJsonBody(request, 4096));
  } catch {
    application = null;
  }
  if (!application) return jsonResponse({ error: "validation_failed" }, 422);

  try {
    const profile = await memberProfile(env, auth.user.id);
    if (!profile) return jsonResponse({ error: "account_setup_incomplete" }, 409);
    if (profile.approval_status === "suspended") return jsonResponse({ error: "account_unavailable" }, 403);
    if (profile.approval_status === "approved") return jsonResponse({ error: "already_approved" }, 409);
    if (await ownApplication(env, auth.user.id)) return jsonResponse({ error: "application_exists" }, 409);

    const rows = await serviceRoleRequest(env, "/rest/v1/join_applications", {
      method: "POST",
      headers: { prefer: "return=representation" },
      body: JSON.stringify({
        user_id: auth.user.id,
        email: auth.user.email.toLowerCase(),
        ...application,
      }),
    });
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Invalid Supabase response.");
    const row = rows[0];
    return jsonResponse({ application: {
      id: row.id,
      department_interest: row.department_interest,
      whatsapp_number: row.whatsapp_number,
      motivation: row.motivation,
      status: row.status,
      created_at: row.created_at,
    } }, 201);
  } catch (error) {
    if (error?.upstreamStatus === 409) return jsonResponse({ error: "application_exists" }, 409);
    logServerError("applications_create", error);
    return serverError();
  }
}
