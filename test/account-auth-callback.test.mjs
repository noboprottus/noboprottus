import assert from "node:assert/strict";
import test from "node:test";
import { classifySignInError, parseAuthCallback } from "../public/account-auth.js";

test("signup confirmation callback returns its session and expiry", () => {
  const result = parseAuthCallback("#access_token=access&refresh_token=refresh&expires_in=1800&type=signup");
  assert.deepEqual(result, {
    type: "signup",
    session: { access_token: "access", refresh_token: "refresh", expires_in: 1800 }
  });
});

test("password recovery callback is recognized separately from signup", () => {
  const result = parseAuthCallback("#access_token=access&refresh_token=refresh&type=recovery");
  assert.equal(result.type, "recovery");
  assert.equal(result.session.expires_in, 3600);
});

test("callback parser ignores unsupported, failed, and incomplete fragments", () => {
  assert.equal(parseAuthCallback("#access_token=access&refresh_token=refresh&type=magiclink"), null);
  assert.equal(parseAuthCallback("#error=access_denied&type=signup"), null);
  assert.equal(parseAuthCallback("#access_token=access&type=signup"), null);
  assert.equal(parseAuthCallback(""), null);
});

test("sign-in errors explain credentials, email confirmation, CAPTCHA, timeout, and service failures", () => {
  assert.equal(classifySignInError({ status: 400, code: "invalid_credentials" }), "invalid_credentials");
  assert.equal(classifySignInError({ status: 400, code: "email_not_confirmed" }), "unconfirmed");
  assert.equal(classifySignInError({ status: 400, message: "auth_request_failed", code: "captcha_verification_failed" }), "captcha");
  assert.equal(classifySignInError({ status: 400, code: "invalid_grant captcha verification failed" }), "captcha");
  assert.equal(classifySignInError({ status: 429 }), "rate_limited");
  assert.equal(classifySignInError({ name: "TimeoutError" }), "timeout");
  assert.equal(classifySignInError({ name: "TypeError" }), "network");
  assert.equal(classifySignInError(new Error("captcha_required")), "captcha");
});
