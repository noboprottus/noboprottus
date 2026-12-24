import { jsonResponse, logServerError, publicRuntimeConfig } from "../../_shared.js";

export async function onRequestGet({ env }) {
  try {
    return jsonResponse(publicRuntimeConfig(env));
  } catch (error) {
    logServerError("public_config", error);
    return jsonResponse({ error: "service_unavailable" }, 503);
  }
}
