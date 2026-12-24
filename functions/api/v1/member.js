import {
  authenticatedUser,
  jsonResponse,
  logServerError,
  memberProfile,
  serverError,
  serviceRoleRequest,
} from "../../_shared.js";

export async function onRequestGet({ request, env }) {
  let user;
  try {
    user = await authenticatedUser(request, env);
  } catch (error) {
    logServerError("member_auth", error);
    return serverError();
  }
  if (!user) return jsonResponse({ error: "authentication_required" }, 401);
  if (typeof user.email_confirmed_at !== "string" || !user.email_confirmed_at) {
    return jsonResponse({ error: "email_verification_required" }, 403);
  }

  try {
    const profile = await memberProfile(env, user.id);
    if (!profile) return jsonResponse({ error: "account_setup_incomplete" }, 409);
    if (profile.approval_status !== "approved") {
      return jsonResponse({ error: "membership_not_approved" }, 403);
    }

    const eventQuery = new URLSearchParams({
      select: "id,title_en,title_bn,summary_en,summary_bn,starts_at,timezone,ends_at,location_en,location_bn,audience",
      status: "eq.published",
      audience: "in.(public,members)",
      order: "starts_at.asc,id.asc",
      limit: "200",
    });
    const announcementQuery = new URLSearchParams({
      select: "id,title_en,title_bn,body_en,body_bn,created_at,audience",
      status: "eq.published",
      audience: "in.(public,members)",
      order: "created_at.desc,id.asc",
      limit: "100",
    });
    const [events, announcements] = await Promise.all([
      serviceRoleRequest(env, `/rest/v1/events?${eventQuery}`, { method: "GET" }),
      serviceRoleRequest(env, `/rest/v1/announcements?${announcementQuery}`, { method: "GET" }),
    ]);
    if (!Array.isArray(events) || !Array.isArray(announcements)) throw new Error("Invalid Supabase response.");

    return jsonResponse({
      profile,
      events: events.map((row) => ({
        id: row.id,
        title_en: row.title_en,
        title_bn: row.title_bn,
        summary_en: row.summary_en,
        summary_bn: row.summary_bn,
        starts_at: row.starts_at,
        timezone: row.timezone,
        ends_at: row.ends_at,
        location_en: row.location_en,
        location_bn: row.location_bn,
      })),
      announcements: announcements.map((row) => ({
        id: row.id,
        title_en: row.title_en,
        title_bn: row.title_bn,
        body_en: row.body_en,
        body_bn: row.body_bn,
        created_at: row.created_at,
      })),
    });
  } catch (error) {
    logServerError("member_content", error);
    return serverError();
  }
}
