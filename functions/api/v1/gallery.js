import { jsonResponse, logServerError, publicImageUrl, PUBLIC_CACHE_CONTROL, selectPublishedRows, serverError } from "../../_shared.js";

export async function onRequestGet({ env }) {
  try {
    const rows = await selectPublishedRows(
      env,
      "gallery_items",
      "id,storage_path,alt_en,alt_bn,caption_en,caption_bn",
      "created_at.desc,id.asc",
    );
    const items = rows.map((row) => {
      const item = {
        id: row.id,
        url: publicImageUrl(env, row.storage_path),
        alt: { en: row.alt_en, bn: row.alt_bn },
      };
      if (row.caption_en || row.caption_bn) {
        item.caption = { en: row.caption_en ?? null, bn: row.caption_bn ?? null };
      }
      return item;
    });
    return jsonResponse({ items }, 200, PUBLIC_CACHE_CONTROL);
  } catch (error) {
    logServerError("gallery", error);
    return serverError();
  }
}
