import assert from "node:assert/strict";
import test from "node:test";
import { parseAuthCallback } from "../public/account-auth.js";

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
