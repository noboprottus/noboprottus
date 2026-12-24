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
