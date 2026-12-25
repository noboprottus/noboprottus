import {
  authenticatedUser,
  jsonResponse,
  logServerError,
  memberProfile,
  serverError,
  serviceRoleRequest,
} from "../../../_shared.js";

async function requireAdmin(request, env) {
  let user;
  try {
    user = await authenticatedUser(request, env);
  } catch (error) {
    logServerError("admin_contact_auth", error);
    return { response: serverError() };
  }
  if (!user) return { response: jsonResponse({ error: "authentication_required" }, 401) };
  if (!user.email_confirmed_at) {
    return { response: jsonResponse({ error: "email_verification_required" }, 403) };
  }

  try {
    const profile = await memberProfile(env, user.id);
    if (!profile || profile.approval_status !== "approved" || profile.role !== "admin_executive") {
      return { response: jsonResponse({ error: "forbidden" }, 403) };
    }
    return { user };
  } catch (error) {
    logServerError("admin_contact_profile", error);
    return { response: serverError() };
  }
}

export async function onRequestGet({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth.response) return auth.response;

  try {
    const query = new URLSearchParams({
      select: "id,name,email,phone,subject,message,locale,created_at",
      order: "created_at.desc,id.asc",
      limit: "200",
    });
    const messages = await serviceRoleRequest(
      env,
      `/rest/v1/contact_messages?${query}`,
      { method: "GET" },
      "admin",
    );
    if (!Array.isArray(messages)) throw new Error("Invalid Supabase response.");
    return jsonResponse({ messages });
  } catch (error) {
    logServerError("admin_contact_read", error);
    return serverError();
  }
}
