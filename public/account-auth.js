export function parseAuthCallback(hash) {
  const fragment = typeof hash === "string" ? hash.replace(/^#/u, "") : "";
  const params = new URLSearchParams(fragment);
  const type = params.get("type");
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if ((type !== "signup" && type !== "recovery") || !accessToken || !refreshToken) return null;

  const parsedExpiry = Number(params.get("expires_in"));
  return {
    type,
    session: {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: Number.isFinite(parsedExpiry) && parsedExpiry > 0 ? parsedExpiry : 3600
    }
  };
}

export function classifySignInError(error) {
  const code = typeof error?.code === "string" ? error.code.toLowerCase() : "";
  if (error?.message === "captcha_required" || code.includes("captcha")) return "captcha";
  if (code.includes("email") && code.includes("confirm")) return "unconfirmed";
  if (error?.status === 429 || code.includes("rate_limit")) return "rate_limited";
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "timeout";
  if (error?.status === 400 || error?.status === 401 || code.includes("invalid_credentials")) return "invalid_credentials";
  if (error?.name === "TypeError") return "network";
  return "failed";
}
