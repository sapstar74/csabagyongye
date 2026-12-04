// Csabagyöngye – IP-cím → hely és szolgáltató (IPGeolocation.io), csak az aktivitás-adminnak.
// Bemenet: POST { ips: string[] } (legfeljebb 50). Kimenet: { results: { [ip]: {...} }, failed: string[], key: boolean }.
// A már ismert címeket az ip_info táblából adja, a hiányzókat lekérdezi és elmenti.
// Titok: IPGEO_KEY (IPGeolocation.io API-kulcs, Supabase → Edge Functions → Secrets).
import postgres from "npm:postgres@3.4.5";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/, IPV6 = /^[0-9a-f:]+$/i;

async function userId(auth: string): Promise<string | null> {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY")! },
  });
  if (!r.ok) return null;
  return (await r.json()).id ?? null;
}

async function geo(ip: string, key: string) {
  const r = await fetch(`https://api.ipgeolocation.io/v3/ipgeo?apiKey=${encodeURIComponent(key)}&ip=${encodeURIComponent(ip)}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const l = j.location ?? {}, a = j.asn ?? {};
  return {
    ip, country: l.country_name ?? null, country_code: l.country_code2 ?? null, region: l.state_prov ?? null,
    city: l.city ?? null, isp: a.organization ?? null, org: a.as_number ?? null, source: "ipgeolocation.io",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST kell" }, 405);
  const uid = await userId(req.headers.get("Authorization") ?? "");
  if (!uid) return json({ error: "Belépés szükséges" }, 401);
  const [adm] = await sql`select 1 as ok from private.stat_admins where user_id = ${uid}`;
  if (!adm) return json({ error: "Nincs jogosultság" }, 403);

  const body = await req.json().catch(() => ({}));
  const ips: string[] = [...new Set<string>((body.ips ?? []).map((x: unknown) => String(x).trim()))]
    .filter((x) => IPV4.test(x) || (x.includes(":") && IPV6.test(x))).slice(0, 50);
  const results: Record<string, unknown> = {};
  if (!ips.length) return json({ results, failed: [], key: !!Deno.env.get("IPGEO_KEY") });

  const known = await sql`select host(ip) as ip, country, country_code, region, city, isp, org, source
                          from public.ip_info where ip = any(${ips}::inet[])`;
  for (const k of known) results[k.ip] = k;
  const key = Deno.env.get("IPGEO_KEY");
  const failed: string[] = [];
  for (const ip of ips.filter((x) => !results[x])) {
    if (!key) { failed.push(ip); continue; }
    try {
      const g = await geo(ip, key);
      await sql`insert into public.ip_info (ip, country, country_code, region, city, isp, org, source)
                values (${ip}::inet, ${g.country}, ${g.country_code}, ${g.region}, ${g.city}, ${g.isp}, ${g.org}, ${g.source})
                on conflict (ip) do update set country = excluded.country, country_code = excluded.country_code,
                  region = excluded.region, city = excluded.city, isp = excluded.isp, org = excluded.org,
                  source = excluded.source, looked_up_at = now()`;
      results[ip] = g;
    } catch (_e) {
      failed.push(ip);
    }
  }
  return json({ results, failed, key: !!key });
});
