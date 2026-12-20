import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function queryPublishedEvents({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (typeof supabaseUrl !== "string" || typeof anonKey !== "string" || !anonKey) {
    throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY are required.");
  }

  let baseUrl;
  try {
    baseUrl = new URL(supabaseUrl);
  } catch {
    throw new Error("SUPABASE_URL must be a valid HTTPS URL.");
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password) {
    throw new Error("SUPABASE_URL must be a valid HTTPS URL.");
  }

  const endpoint = new URL("/rest/v1/events", baseUrl);
  endpoint.searchParams.set("select", "id");
  endpoint.searchParams.set("limit", "1");

  const response = await fetchImpl(endpoint, {
    method: "GET",
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${anonKey}`,
      accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Supabase keep-alive failed with HTTP ${response.status}.`);
  }
  return response;
}

async function main() {
  try {
    await queryPublishedEvents({
      supabaseUrl: process.env.SUPABASE_URL,
      anonKey: process.env.SUPABASE_ANON_KEY,
    });
    console.log("Supabase keep-alive query succeeded.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Supabase keep-alive failed.");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
