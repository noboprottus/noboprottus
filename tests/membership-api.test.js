import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet as getApplications, onRequestPost as postApplication } from "../functions/api/v1/applications.js";
import { onRequestGet as getPublicConfig } from "../functions/api/v1/config.js";
import { onRequestGet as getMember } from "../functions/api/v1/member.js";
import { onRequestGet as getProfile, onRequestPatch as patchProfile } from "../functions/api/v1/profile.js";
import { onRequestGet as getAdminMembers, onRequestPatch as patchAdminMembers } from "../functions/api/v1/admin/members.js";
import { onRequestGet as getAdminContact } from "../functions/api/v1/admin/contact.js";
import { onRequestPost as postAdminContent } from "../functions/api/v1/admin/content.js";
import { onRequestPatch as patchAdminContent } from "../functions/api/v1/admin/content.js";

const origin = "https://noboprottus.devs.surf";
const userId = "10000000-0000-4000-8000-000000000001";
const otherUserId = "10000000-0000-4000-8000-000000000002";
const applicationId = "20000000-0000-4000-8000-000000000001";
const token = "a".repeat(48);
const env = {
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: `sb_publishable_${"P".repeat(32)}`,
  SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.test-signature",
};
const originalFetch = globalThis.fetch;

beforeEach(() => { globalThis.fetch = originalFetch; });
afterEach(() => { globalThis.fetch = originalFetch; });

test("public runtime config exposes only public keys and suppresses secret-shaped values", async () => {
  const response = await getPublicConfig({
    env: {
      ...env,
      TURNSTILE_SITE_KEY: "site-key-public",
      TURNSTILE_SECRET_KEY: "turnstile-private-secret",
    },
  });
  assert.deepEqual(await response.json(), {
    supabaseUrl: "https://project-ref.supabase.co",
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
    turnstileSiteKey: "site-key-public",
  });

  const secretAsPublic = await getPublicConfig({
    env: {
      SUPABASE_URL: env.SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: "sb_secret_do_not_publish_this_secret_key",
      SUPABASE_SECRET_KEY: "sb_secret_do_not_publish_this_secret_key",
      TURNSTILE_SITE_KEY: "same-as-secret",
      TURNSTILE_SECRET_KEY: "same-as-secret",
    },
  });
  assert.deepEqual(await secretAsPublic.json(), {
    supabaseUrl: "https://project-ref.supabase.co",
    publishableKey: "",
    turnstileSiteKey: "",
  });
});

function makeRequest(path, { method = "GET", body, requestOrigin = origin, withToken = true } = {}) {
  const headers = {};
  if (requestOrigin) headers.origin = requestOrigin;
  if (withToken) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${origin}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function user(overrides = {}) {
  return {
    id: userId,
    email: "member@example.org",
    email_confirmed_at: "2026-12-24T00:00:00Z",
    ...overrides,
  };
}

function profile(overrides = {}) {
  return {
    user_id: userId,
    display_name: "Member",
    role: "general_member",
    approval_status: "pending",
    created_at: "2026-12-24T00:00:00Z",
    ...overrides,
  };
}

function installFetch({ authUser = user(), profiles = [profile()], applications = [], events = [], announcements = [], contactMessages = [], contentUpdateRows } = {}) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname === "/auth/v1/user") {
      return authUser ? Response.json(authUser) : Response.json({ message: "invalid token" }, { status: 401 });
    }
    if (url.pathname === "/rest/v1/member_profiles") {
      const targetUser = url.searchParams.get("user_id")?.slice(3);
      const rows = targetUser ? profiles.filter((row) => row.user_id === targetUser) : profiles;
      if (init.method === "PATCH") {
        const body = JSON.parse(init.body);
        return Response.json(rows.map((row) => ({ ...row, display_name: body.display_name })));
      }
      return Response.json(rows);
    }
    if (url.pathname === "/rest/v1/join_applications") {
      if ((init.method ?? "GET") === "POST") {
        const inserted = { ...JSON.parse(init.body), id: applicationId, status: "pending", created_at: "2026-12-24T00:00:00Z" };
        return Response.json([inserted], { status: 201 });
      }
      const targetUser = url.searchParams.get("user_id")?.slice(3);
      return Response.json(targetUser ? applications.filter((row) => row.user_id === targetUser) : applications);
    }
    if (url.pathname === "/rest/v1/contact_messages") return Response.json(contactMessages);
    if (url.pathname === "/rest/v1/rpc/review_join_application" || url.pathname === "/rest/v1/rpc/admin_update_member_profile") {
      return new Response(null, { status: 204 });
    }
    if (["/rest/v1/events", "/rest/v1/announcements", "/rest/v1/gallery_items"].includes(url.pathname)) {
      if (["POST", "PATCH"].includes(init.method)) {
        if (init.method === "PATCH" && contentUpdateRows !== undefined) return Response.json(contentUpdateRows);
        return Response.json([{ ...JSON.parse(init.body), id: "30000000-0000-4000-8000-000000000001" }]);
      }
      if (url.pathname === "/rest/v1/events") return Response.json(events);
      if (url.pathname === "/rest/v1/announcements") return Response.json(announcements);
      return Response.json([]);
    }
    return Response.json({ message: "unexpected test request" }, { status: 404 });
  };
  return calls;
}

test("contact inbox is restricted to verified executive admins and returns only recent fields", async () => {
  const deniedCases = [
    { authUser: null, expectedStatus: 401 },
    { authUser: user({ email_confirmed_at: null }), profiles: [profile({ role: "admin_executive", approval_status: "approved" })], expectedStatus: 403 },
    { profiles: [profile({ role: "admin_executive", approval_status: "pending" })], expectedStatus: 403 },
    { profiles: [profile({ role: "department_head", approval_status: "approved" })], expectedStatus: 403 },
  ];

  for (const options of deniedCases) {
    const calls = installFetch(options);
    const response = await getAdminContact({ request: makeRequest("/api/v1/admin/contact"), env });
    assert.equal(response.status, options.expectedStatus);
    assert.equal(calls.some((call) => call.url.pathname === "/rest/v1/contact_messages"), false);
  }

  const contactMessage = {
    id: "40000000-0000-4000-8000-000000000001",
    name: "Visitor",
    email: "visitor@example.org",
    phone: "+880 1712 345678",
    subject: "Question",
    message: "Please contact me.",
    locale: "en",
    created_at: "2026-12-25T00:00:00Z",
  };
  const calls = installFetch({
    profiles: [profile({ role: "admin_executive", approval_status: "approved" })],
    contactMessages: [contactMessage],
  });
  const response = await getAdminContact({ request: makeRequest("/api/v1/admin/contact"), env });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { messages: [contactMessage] });
  const query = calls.find((call) => call.url.pathname === "/rest/v1/contact_messages");
  assert.equal(query.url.searchParams.get("limit"), "200");
  assert.equal(query.url.searchParams.get("order"), "created_at.desc,id.asc");
  assert.equal(query.init.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
});

test("members can read their own profile and update only their display name", async () => {
  const calls = installFetch();
  const read = await getProfile({ request: makeRequest("/api/v1/profile"), env });
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), {
    profile: profile(),
    email: "member@example.org",
    emailVerified: true,
  });

  const updated = await patchProfile({
    request: makeRequest("/api/v1/profile", { method: "PATCH", body: { display_name: "  Member Updated  " } }),
    env,
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).profile.display_name, "Member Updated");
  const update = calls.find((call) => call.url.pathname === "/rest/v1/member_profiles" && call.init.method === "PATCH");
  assert.equal(update.url.searchParams.get("user_id"), `eq.${userId}`);
  assert.deepEqual(JSON.parse(update.init.body), { display_name: "Member Updated" });
  assert.equal(update.init.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
  assert.equal(update.init.headers.authorization, `Bearer ${token}`);
});

test("profile reads require a valid user session", async () => {
  const calls = installFetch({ authUser: null });
  const response = await getProfile({ request: makeRequest("/api/v1/profile"), env });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "authentication_required" });
  assert.equal(calls.some((call) => call.url.pathname === "/rest/v1/member_profiles"), false);
});

test("profile updates reject cross-origin, unverified, and invalid requests", async () => {
  const calls = installFetch();
  const crossOrigin = await patchProfile({
    request: makeRequest("/api/v1/profile", { method: "PATCH", requestOrigin: "https://attacker.example", body: { display_name: "Name" } }),
    env,
  });
  assert.equal(crossOrigin.status, 403);

  const unverifiedCalls = installFetch({ authUser: user({ email_confirmed_at: null }) });
  const unverified = await patchProfile({
    request: makeRequest("/api/v1/profile", { method: "PATCH", body: { display_name: "Name" } }),
    env,
  });
  assert.equal(unverified.status, 403);
  assert.deepEqual(await unverified.json(), { error: "email_verification_required" });

  const invalidCalls = installFetch();
  const invalid = await patchProfile({
    request: makeRequest("/api/v1/profile", { method: "PATCH", body: { display_name: "\u0001" } }),
    env,
  });
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), { error: "validation_failed" });
  assert.equal(calls.some((call) => call.init.method === "PATCH"), false);
  assert.equal(unverifiedCalls.some((call) => call.init.method === "PATCH"), false);
  assert.equal(invalidCalls.some((call) => call.init.method === "PATCH"), false);
});

test("application creation requires same-origin JSON and an authenticated session", async () => {
  const calls = installFetch();
  const crossOrigin = makeRequest("/api/v1/applications", {
    method: "POST",
    requestOrigin: "https://attacker.example",
    body: { motivation: "I would like to join." },
  });
  const rejectedOrigin = await postApplication({ request: crossOrigin, env });
  assert.equal(rejectedOrigin.status, 403);
  assert.deepEqual(await rejectedOrigin.json(), { error: "same_origin_required" });
  assert.equal(calls.length, 0);

  const anonymous = makeRequest("/api/v1/applications", { withToken: false });
  const rejectedSession = await getApplications({ request: anonymous, env });
  assert.equal(rejectedSession.status, 401);
  assert.deepEqual(await rejectedSession.json(), { error: "authentication_required" });
});

test("members can read their own application and optional WhatsApp number", async () => {
  const application = {
    id: applicationId,
    user_id: userId,
    department_interest: "Community",
    whatsapp_number: "+880 1712 345678",
    motivation: "I want to contribute to local projects.",
    status: "pending",
    created_at: "2026-12-24T00:00:00Z",
    reviewed_at: null,
  };
  const calls = installFetch({ applications: [application] });
  const response = await getApplications({ request: makeRequest("/api/v1/applications"), env });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).application, application);
  const read = calls.find((call) => call.url.pathname === "/rest/v1/join_applications");
  assert.match(read.url.searchParams.get("select"), /whatsapp_number/u);
  assert.equal(read.url.searchParams.get("user_id"), `eq.${userId}`);
});

test("approved executive admins receive WhatsApp numbers for application review", async () => {
  const application = {
    id: applicationId,
    user_id: otherUserId,
    email: "other@example.org",
    department_interest: "Community",
    whatsapp_number: "+880 1712 345678",
    motivation: "I want to contribute to local projects.",
    status: "pending",
    created_at: "2026-12-24T00:00:00Z",
  };
  const calls = installFetch({
    profiles: [profile({ role: "admin_executive", approval_status: "approved" })],
    applications: [application],
  });
  const response = await getAdminMembers({ request: makeRequest("/api/v1/admin/members"), env });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).applications[0].whatsapp_number, application.whatsapp_number);
  const query = calls.find((call) => call.url.pathname === "/rest/v1/join_applications");
  assert.match(query.url.searchParams.get("select"), /whatsapp_number/u);
});

test("application creation requires confirmed email and a pending profile", async () => {
  installFetch({ authUser: user({ email_confirmed_at: null }) });
  const unverified = await postApplication({
    request: makeRequest("/api/v1/applications", { method: "POST", body: { motivation: "I would like to join." } }),
    env,
  });
  assert.equal(unverified.status, 403);
  assert.deepEqual(await unverified.json(), { error: "email_verification_required" });

  installFetch({ profiles: [profile({ approval_status: "approved" })] });
  const approved = await postApplication({
    request: makeRequest("/api/v1/applications", { method: "POST", body: { motivation: "I would like to join." } }),
    env,
  });
  assert.equal(approved.status, 409);
  assert.deepEqual(await approved.json(), { error: "already_approved" });
});

test("application creation enforces UI length bounds and ignores client role fields", async () => {
  const invalidCalls = installFetch();
  const tooShort = await postApplication({
    request: makeRequest("/api/v1/applications", { method: "POST", body: { motivation: "Too short" } }),
    env,
  });
  assert.equal(tooShort.status, 422);
  assert.equal(invalidCalls.filter((call) => call.init.method === "POST").length, 0);

  const calls = installFetch();
  const response = await postApplication({
    request: makeRequest("/api/v1/applications", {
      method: "POST",
      body: {
        department_interest: "Community",
        whatsapp_number: " +880 1712 345678 ",
        motivation: "I want to contribute to local projects.",
        user_id: otherUserId,
        email: "attacker@example.org",
        role: "admin_executive",
        approval_status: "approved",
      },
    }),
    env,
  });
  assert.equal(response.status, 201);
  const insert = calls.find((call) => call.url.pathname === "/rest/v1/join_applications" && call.init.method === "POST");
  assert.deepEqual(JSON.parse(insert.init.body), {
    user_id: userId,
    email: "member@example.org",
    department_interest: "Community",
    whatsapp_number: "+880 1712 345678",
    motivation: "I want to contribute to local projects.",
  });
  assert.deepEqual(await response.json(), {
    application: {
      id: applicationId,
      department_interest: "Community",
      whatsapp_number: "+880 1712 345678",
      motivation: "I want to contribute to local projects.",
      status: "pending",
      created_at: "2026-12-24T00:00:00Z",
    },
  });
});

test("application WhatsApp number is optional and validated", async () => {
  const calls = installFetch();
  const invalid = await postApplication({
    request: makeRequest("/api/v1/applications", {
      method: "POST",
      body: { whatsapp_number: "call me maybe", motivation: "I want to contribute to local projects." },
    }),
    env,
  });
  assert.equal(invalid.status, 422);
  assert.equal(calls.some((call) => call.init.method === "POST"), false);

  installFetch();
  const omitted = await postApplication({
    request: makeRequest("/api/v1/applications", {
      method: "POST",
      body: { whatsapp_number: "   ", motivation: "I want to contribute to local projects." },
    }),
    env,
  });
  assert.equal(omitted.status, 201);
  const payload = await omitted.json();
  assert.equal(payload.application.whatsapp_number, null);
});

test("member content requires a verified, approved account", async () => {
  installFetch({ authUser: user({ email_confirmed_at: null }), profiles: [profile({ approval_status: "approved" })] });
  const unverified = await getMember({ request: makeRequest("/api/v1/member"), env });
  assert.equal(unverified.status, 403);
  assert.deepEqual(await unverified.json(), { error: "email_verification_required" });

  installFetch({ profiles: [profile()] });
  const pending = await getMember({ request: makeRequest("/api/v1/member"), env });
  assert.equal(pending.status, 403);
  assert.deepEqual(await pending.json(), { error: "membership_not_approved" });
});

test("approved member content returns only the allowlisted bilingual projection", async () => {
  const calls = installFetch({
    profiles: [profile({ approval_status: "approved" })],
    events: [{
      id: "event-1", title_en: "Meeting", title_bn: "সভা", summary_en: "Details", summary_bn: "বিবরণ",
      starts_at: "2026-12-25T10:00:00Z", timezone: "Asia/Dhaka", ends_at: null, location_en: null,
      location_bn: null, audience: "members", secret: "must not escape",
    }],
    announcements: [{
      id: "notice-1", title_en: "Notice", title_bn: "খবর", body_en: "Details", body_bn: "বিবরণ",
      created_at: "2026-12-24T00:00:00Z", audience: "members",
    }],
  });
  const response = await getMember({ request: makeRequest("/api/v1/member"), env });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    profile: profile({ approval_status: "approved" }),
    events: [{
      id: "event-1", title_en: "Meeting", title_bn: "সভা", summary_en: "Details", summary_bn: "বিবরণ",
      starts_at: "2026-12-25T10:00:00Z", timezone: "Asia/Dhaka", ends_at: null, location_en: null, location_bn: null,
    }],
    announcements: [{
      id: "notice-1", title_en: "Notice", title_bn: "খবর", body_en: "Details", body_bn: "বিবরণ",
      created_at: "2026-12-24T00:00:00Z",
    }],
  });
  const contentQueries = calls.filter((call) => call.url.pathname === "/rest/v1/events" || call.url.pathname === "/rest/v1/announcements");
  assert.equal(contentQueries.length, 2);
  assert.ok(contentQueries.every((call) => call.url.searchParams.get("audience") === "in.(public,members)"));
});

test("department heads can create member-only announcements but cannot publish public content or gallery items", async () => {
  const calls = installFetch({ profiles: [profile({ role: "department_head", approval_status: "approved" })] });
  const content = {
    type: "announcement",
    status: "draft",
    title_en: "Update",
    title_bn: "খবর",
    body_en: "Members update",
    body_bn: "সদস্যদের খবর",
  };
  const created = await postAdminContent({
    request: makeRequest("/api/v1/admin/content", { method: "POST", body: content }),
    env,
  });
  assert.equal(created.status, 201);
  const inserted = calls.find((call) => call.url.pathname === "/rest/v1/announcements" && call.init.method === "POST");
  assert.equal(JSON.parse(inserted.init.body).audience, "members");

  const publicContent = await postAdminContent({
    request: makeRequest("/api/v1/admin/content", { method: "POST", body: { ...content, audience: "public" } }),
    env,
  });
  assert.equal(publicContent.status, 403);
  const gallery = await postAdminContent({
    request: makeRequest("/api/v1/admin/content", {
      method: "POST",
      body: { type: "gallery", status: "draft", storage_path: "safe/item.webp", alt_en: "Photo", alt_bn: "ছবি" },
    }),
    env,
  });
  assert.equal(gallery.status, 403);
});

test("department-head edits atomically require the item to remain member-only", async () => {
  const itemId = "30000000-0000-4000-8000-000000000001";
  const calls = installFetch({
    profiles: [profile({ role: "department_head", approval_status: "approved" })],
    announcements: [{
      id: itemId, status: "draft", audience: "members", title_en: "Update", title_bn: "Update",
      body_en: "Members update", body_bn: "Members update",
    }],
    contentUpdateRows: [],
  });
  const response = await patchAdminContent({
    request: makeRequest("/api/v1/admin/content", {
      method: "PATCH",
      body: { type: "announcement", id: itemId, title_en: "Changed update" },
    }),
    env,
  });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "content_changed" });
  const update = calls.find((call) => call.url.pathname === "/rest/v1/announcements" && call.init.method === "PATCH");
  assert.equal(update.url.searchParams.get("audience"), "eq.members");
});

test("only an approved executive admin can review applications, and reviewer identity comes from auth", async () => {
  const noAdminCalls = installFetch({ profiles: [profile({ role: "general_member", approval_status: "approved" })] });
  const denied = await patchAdminMembers({
    request: makeRequest("/api/v1/admin/members", {
      method: "PATCH",
      body: { application_id: applicationId, decision: "approved", role: "admin_executive" },
    }),
    env,
  });
  assert.equal(denied.status, 403);
  assert.equal(noAdminCalls.some((call) => call.url.pathname.startsWith("/rest/v1/rpc/")), false);

  const calls = installFetch({ profiles: [profile({ role: "admin_executive", approval_status: "approved" })] });
  const approved = await patchAdminMembers({
    request: makeRequest("/api/v1/admin/members", {
      method: "PATCH",
      body: { application_id: applicationId, decision: "approved", role: "department_head", reviewer_id: otherUserId },
    }),
    env,
  });
  assert.equal(approved.status, 200);
  const rpc = calls.find((call) => call.url.pathname === "/rest/v1/rpc/review_join_application");
  assert.deepEqual(JSON.parse(rpc.init.body), {
    p_application_id: applicationId,
    p_decision: "approved",
    p_role: "department_head",
    p_reviewer_id: userId,
  });
});

test("an administrator cannot remove their own executive access through the API", async () => {
  const calls = installFetch({ profiles: [profile({ role: "admin_executive", approval_status: "approved" })] });
  const response = await patchAdminMembers({
    request: makeRequest("/api/v1/admin/members", {
      method: "PATCH",
      body: { user_id: userId, role: "general_member", approval_status: "approved" },
    }),
    env,
  });
  assert.equal(response.status, 409);
  assert.equal(calls.some((call) => call.url.pathname === "/rest/v1/rpc/admin_update_member_profile"), false);
});
