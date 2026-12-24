import { jsonResponse, logServerError, PUBLIC_CACHE_CONTROL, selectPublishedRows, serverError } from "../../_shared.js";

export async function onRequestGet({ env }) {
  try {
    const rows = await selectPublishedRows(
      env,
      "events",
      "id,title_en,title_bn,summary_en,summary_bn,starts_at,timezone,ends_at,location_en,location_bn",
      "starts_at.asc,id.asc",
      { audience: "eq.public" },
    );
    const items = rows.map((row) => {
      const item = {
        id: row.id,
        title: { en: row.title_en, bn: row.title_bn },
        summary: { en: row.summary_en, bn: row.summary_bn },
        starts_at: row.starts_at,
        timezone: row.timezone,
      };
      if (row.ends_at) item.ends_at = row.ends_at;
      if (row.location_en || row.location_bn) {
        item.location = { en: row.location_en ?? null, bn: row.location_bn ?? null };
      }
      return item;
    });
    return jsonResponse({ items }, 200, PUBLIC_CACHE_CONTROL);
  } catch (error) {
    logServerError("events", error);
    return serverError();
  }
}
