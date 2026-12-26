import {
  authenticatedUser,
  jsonResponse,
  logServerError,
  memberProfile,
  readJsonBody,
  sameOriginJsonRequest,
  serverError,
  serviceRoleRequest,
} from "../../../_shared.js";

const ROLES = new Set(["general_member", "department_head", "admin_executive"]);
const DECISIONS = new Set(["approved", "rejected"]);
const PROFILE_STATUSES = new Set(["pending", "approved", "rejected", "suspended"]);

async function requireAdmin(request, env, scope) {
  let user;
  try {
    user = await authenticatedUser(request, env);
  } catch (error) {
    logServerError(`${scope}_auth`, error);
    return { response: serverError() };
  }
  if (!user) return { response: jsonResponse({ error: "authentication_required" }, 401) };
  if (typeof user.email_confirmed_at !== "string" || !user.email_confirmed_at) {
    return { response: jsonResponse({ error: "email_verification_required" }, 403) };
  }

  try {
    const profile = await memberProfile(env, user.id);
    if (!profile || profile.approval_status !== "approved" || profile.role !== "admin_executive") {
      return { response: jsonResponse({ error: "forbidden" }, 403) };
    }
    return { user, profile };
  } catch (error) {
    logServerError(`${scope}_profile`, error);
    return { response: serverError() };
  }
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAdmin(request, env, "admin_members");
  if (auth.response) return auth.response;

  try {
    const applicationQuery = new URLSearchParams({
      select: "id,user_id,email,department_interest,whatsapp_number,motivation,status,created_at,reviewed_at,reviewed_by",
      order: "created_at.desc,id.asc",
      limit: "500",
    });
    const profileQuery = new URLSearchParams({
      select: "user_id,display_name,role,approval_status,created_at",
      order: "created_at.desc,user_id.asc",
      limit: "500",
    });
    const [applications, members] = await Promise.all([
      serviceRoleRequest(env, `/rest/v1/join_applications?${applicationQuery}`, { method: "GET" }, "admin"),
      serviceRoleRequest(env, `/rest/v1/member_profiles?${profileQuery}`, { method: "GET" }, "admin"),
    ]);
    if (!Array.isArray(applications) || !Array.isArray(members)) throw new Error("Invalid Supabase response.");
    const displayNames = new Map(members.map((member) => [member.user_id, member.display_name]));
    return jsonResponse({
      applications: applications.map((application) => ({
        ...application,
        display_name: displayNames.get(application.user_id) ?? null,
      })),
      members,
    });
  } catch (error) {
    logServerError("admin_members_read", error);
    return serverError();
  }
}

export async function onRequestPatch({ request, env }) {
  if (!sameOriginJsonRequest(request)) return jsonResponse({ error: "same_origin_required" }, 403);
  const auth = await requireAdmin(request, env, "admin_members");
  if (auth.response) return auth.response;

  let body;
  try {
    body = await readJsonBody(request, 4096);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "validation_failed" }, 422);
  }

  try {
    if (typeof body.application_id === "string") {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(body.application_id)) {
        return jsonResponse({ error: "validation_failed" }, 422);
      }
      if (!DECISIONS.has(body.decision) || !ROLES.has(body.role)) {
        return jsonResponse({ error: "validation_failed" }, 422);
      }
      await serviceRoleRequest(env, "/rest/v1/rpc/review_join_application", {
        method: "POST",
        body: JSON.stringify({
          p_application_id: body.application_id,
          p_decision: body.decision,
          p_role: body.role,
          p_reviewer_id: auth.user.id,
        }),
      }, "admin");
      return jsonResponse({ ok: true });
    }

    if (typeof body.user_id === "string" && ROLES.has(body.role) && PROFILE_STATUSES.has(body.approval_status)) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(body.user_id)) {
        return jsonResponse({ error: "validation_failed" }, 422);
      }
      if (body.user_id === auth.user.id && (body.role !== "admin_executive" || body.approval_status !== "approved")) {
        return jsonResponse({ error: "cannot_remove_own_admin_access" }, 409);
      }
      await serviceRoleRequest(env, "/rest/v1/rpc/admin_update_member_profile", {
        method: "POST",
        body: JSON.stringify({
          p_user_id: body.user_id,
          p_role: body.role,
          p_approval_status: body.approval_status,
          p_reviewer_id: auth.user.id,
        }),
      }, "admin");
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "validation_failed" }, 422);
  } catch (error) {
    logServerError("admin_members_write", error);
    return serverError();
  }
}
