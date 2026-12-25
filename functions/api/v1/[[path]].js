import { jsonResponse } from "../../_shared.js";

export function onRequest() {
  return jsonResponse({ error: "not_found" }, 404);
}
