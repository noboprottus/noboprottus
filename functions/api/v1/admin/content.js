import {
  authenticatedUser,
  jsonResponse,
  logServerError,
  memberProfile,
  publicImageUrl,
  readJsonBody,
  sameOriginJsonRequest,
  serverError,
  serviceRoleRequest,
} from "../../../_shared.js";

const ROLES = new Set(["department_head", "admin_executive"]);
const CONTENT_TYPES = new Set(["event", "announcement", "gallery"]);
const STATUSES = new Set(["draft", "published"]);
const AUDIENCES = new Set(["public", "members"]);
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

async function requireStaff(request, env, scope) {
  let user;
  try {
    user = await authenticatedUser(request, env);
  } catch (error) {
    logServerError(`${scope}_auth`, error);
    return { response: serverError() };
  }
  if (!user) return { response: jsonResponse({ error: "authentication_required" }, 401) };
  if (!user.email_confirmed_at) return { response: jsonResponse({ error: "email_verification_required" }, 403) };

  try {
    const profile = await memberProfile(env, user.id);
    if (!profile || profile.approval_status !== "approved" || !ROLES.has(profile.role)) {
      return { response: jsonResponse({ error: "forbidden" }, 403) };
    }
    return { user, profile };
  } catch (error) {
    logServerError(`${scope}_profile`, error);
    return { response: serverError() };
  }
}

function listQuery(select, order) {
  return new URLSearchParams({ select, order, limit: "500" });
}

export async function onRequestGet({ request, env }) {
  const auth = await requireStaff(request, env, "admin_content");
  if (auth.response) return auth.response;

  try {
    const eventQuery = listQuery(
      "id,status,audience,title_en,title_bn,summary_en,summary_bn,starts_at,timezone,ends_at,location_en,location_bn,created_at,updated_at",
      "starts_at.desc,id.asc",
    );
    const announcementQuery = listQuery(
      "id,status,audience,title_en,title_bn,body_en,body_bn,created_at,updated_at",
      "created_at.desc,id.asc",
    );
    const galleryQuery = listQuery(
      "id,status,storage_path,alt_en,alt_bn,caption_en,caption_bn,event_id,permission_confirmed,created_at",
      "created_at.desc,id.asc",
    );
    if (auth.profile.role === "department_head") {
      eventQuery.set("audience", "eq.members");
      announcementQuery.set("audience", "eq.members");
    }
    const requests = [
      serviceRoleRequest(env, `/rest/v1/events?${eventQuery}`, { method: "GET" }, "admin"),
      serviceRoleRequest(env, `/rest/v1/announcements?${announcementQuery}`, { method: "GET" }, "admin"),
    ];
    if (auth.profile.role === "admin_executive") {
      requests.push(serviceRoleRequest(env, `/rest/v1/gallery_items?${galleryQuery}`, { method: "GET" }, "admin"));
    }
    const [events, announcements, gallery = []] = await Promise.all(requests);
    if (!Array.isArray(events) || !Array.isArray(announcements) || !Array.isArray(gallery)) {
      throw new Error("Invalid Supabase response.");
    }
    return jsonResponse({ events, announcements, gallery });
  } catch (error) {
    logServerError("admin_content_read", error);
    return serverError();
  }
}

function stringField(source, key, max, { required = false, nullable = false } = {}) {
  if (!Object.hasOwn(source, key)) return { present: false };
  const value = source[key];
  if (nullable && value === null) return { present: true, value: null };
  if (typeof value !== "string" || value.length > max) return { invalid: true };
  const trimmed = value.trim();
  if (required && !trimmed) return { invalid: true };
  return { present: true, value: trimmed || (nullable ? null : "") };
}

function buildWrite(type, body) {
  if (!CONTENT_TYPES.has(type)) return null;
  const output = {};
  const common = {
    status: { max: 16, values: STATUSES },
    audience: { max: 16, values: AUDIENCES },
  };
  const fields = type === "event"
    ? {
        title_en: [160, true], title_bn: [160, true], summary_en: [2000, true], summary_bn: [2000, true],
        starts_at: [40, false], timezone: [80, false], ends_at: [40, false],
        location_en: [200, false], location_bn: [200, false],
      }
    : type === "announcement"
      ? { title_en: [160, true], title_bn: [160, true], body_en: [4000, true], body_bn: [4000, true] }
      : {
          storage_path: [1024, true], alt_en: [300, true], alt_bn: [300, true],
          caption_en: [500, false], caption_bn: [500, false],
        };

  for (const [key, [max, required]] of Object.entries(fields)) {
    const result = stringField(body, key, max, { required, nullable: ["ends_at", "location_en", "location_bn", "caption_en", "caption_bn"].includes(key) });
    if (result.invalid) return null;
    if (result.present) output[key] = result.value;
  }
  for (const [key, rule] of Object.entries(common)) {
    if (!Object.hasOwn(body, key)) continue;
    if (typeof body[key] !== "string" || body[key].length > rule.max || !rule.values.has(body[key])) return null;
    output[key] = body[key];
  }
  if (type === "event") {
    for (const key of ["starts_at", "ends_at"]) {
      if (Object.hasOwn(output, key) && output[key] !== null) {
        const date = new Date(output[key]);
        if (Number.isNaN(date.getTime()) || !/^\d{4}-\d{2}-\d{2}T/u.test(output[key])) return null;
        output[key] = date.toISOString();
      }
    }
    if (Object.hasOwn(output, "timezone")) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: output.timezone }).format(0);
      } catch {
        return null;
      }
    }
  }
  if (type === "gallery") {
    if (Object.hasOwn(body, "permission_confirmed")) {
      if (typeof body.permission_confirmed !== "boolean") return null;
      output.permission_confirmed = body.permission_confirmed;
    }
    if (Object.hasOwn(body, "event_id")) {
      if (body.event_id !== null && (typeof body.event_id !== "string" || !ID_PATTERN.test(body.event_id))) return null;
      output.event_id = body.event_id;
    }
  }
  return output;
}

function validAudienceForRole(role, type, data) {
  if (role === "admin_executive") return true;
  if (type === "gallery") return false;
  return data.audience === undefined || data.audience === "members";
}

async function existingItem(env, type, id) {
  const table = type === "event" ? "events" : type === "announcement" ? "announcements" : "gallery_items";
  const select = type === "event"
    ? "id,status,audience,title_en,title_bn,summary_en,summary_bn,starts_at,timezone,ends_at,location_en,location_bn"
    : type === "announcement"
      ? "id,status,audience,title_en,title_bn,body_en,body_bn"
      : "id,status,storage_path,alt_en,alt_bn,caption_en,caption_bn,permission_confirmed,event_id";
  const query = new URLSearchParams({ select, id: `eq.${id}`, limit: "1" });
  const rows = await serviceRoleRequest(env, `/rest/v1/${table}?${query}`, { method: "GET" }, "admin");
  if (!Array.isArray(rows)) throw new Error("Invalid Supabase response.");
  return rows[0] ?? null;
}

function completeForPublication(type, row) {
  const present = (...keys) => keys.every((key) => typeof row[key] === "string" && row[key].trim().length > 0);
  if (type === "event") {
    if (!present("title_en", "title_bn", "summary_en", "summary_bn", "timezone") || !row.starts_at) return false;
    const hasEnglishLocation = typeof row.location_en === "string" && row.location_en.trim().length > 0;
    const hasBengaliLocation = typeof row.location_bn === "string" && row.location_bn.trim().length > 0;
    return hasEnglishLocation === hasBengaliLocation;
  }
  if (type === "announcement") return present("title_en", "title_bn", "body_en", "body_bn");
  return present("storage_path", "alt_en", "alt_bn") && row.permission_confirmed === true;
}

export async function onRequestPost({ request, env }) {
  return writeContent({ request, env, method: "POST" });
}

export async function onRequestPatch({ request, env }) {
  return writeContent({ request, env, method: "PATCH" });
}

async function writeContent({ request, env, method }) {
  if (!sameOriginJsonRequest(request)) return jsonResponse({ error: "same_origin_required" }, 403);
  const auth = await requireStaff(request, env, "admin_content");
  if (auth.response) return auth.response;

  let body;
  try {
    body = await readJsonBody(request, 16384);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.type !== "string") {
    return jsonResponse({ error: "validation_failed" }, 422);
  }
  const payload = buildWrite(body.type, body);
  if (!payload) return jsonResponse({ error: "validation_failed" }, 422);
  if (auth.profile.role === "department_head" && payload.audience === undefined) payload.audience = "members";
  if (!validAudienceForRole(auth.profile.role, body.type, payload)) return jsonResponse({ error: "forbidden" }, 403);
  if (body.type === "gallery" && payload.status === "published" && payload.permission_confirmed !== true) {
    return jsonResponse({ error: "photo_permission_required" }, 422);
  }
  if (body.type === "gallery" && Object.hasOwn(payload, "storage_path")) {
    try {
      publicImageUrl(env, payload.storage_path);
    } catch {
      return jsonResponse({ error: "validation_failed" }, 422);
    }
  }

  try {
    const table = body.type === "event" ? "events" : body.type === "announcement" ? "announcements" : "gallery_items";
    let url = `/rest/v1/${table}`;
    let methodBody = payload;
    if (method === "PATCH") {
      if (typeof body.id !== "string" || !ID_PATTERN.test(body.id)) return jsonResponse({ error: "validation_failed" }, 422);
      const current = await existingItem(env, body.type, body.id);
      if (!current) return jsonResponse({ error: "content_not_found" }, 404);
      if (!validAudienceForRole(auth.profile.role, body.type, { audience: current.audience })) {
        return jsonResponse({ error: "forbidden" }, 403);
      }
      const merged = { ...current, ...payload };
      if (merged.status === "published" && !completeForPublication(body.type, merged)) {
        return jsonResponse(body.type === "gallery" ? { error: "photo_permission_required" } : { error: "content_incomplete" }, 422);
      }
      const updateQuery = new URLSearchParams({ id: `eq.${body.id}` });
      if (auth.profile.role === "department_head") updateQuery.set("audience", "eq.members");
      url += `?${updateQuery}`;
      methodBody = payload;
    } else if (payload.status === "published" && !completeForPublication(body.type, payload)) {
      return jsonResponse(body.type === "gallery" ? { error: "photo_permission_required" } : { error: "content_incomplete" }, 422);
    }
    const rows = await serviceRoleRequest(env, url, {
      method,
      headers: { prefer: "return=representation" },
      body: JSON.stringify(methodBody),
    }, "admin");
    if (!Array.isArray(rows)) throw new Error("Invalid Supabase response.");
    if (rows.length === 0 && method === "PATCH" && auth.profile.role === "department_head") {
      return jsonResponse({ error: "content_changed" }, 409);
    }
    if (rows.length !== 1) throw new Error("Invalid Supabase response.");
    return jsonResponse({ item: rows[0] }, method === "POST" ? 201 : 200);
  } catch (error) {
    logServerError("admin_content_write", error);
    return serverError();
  }
}
