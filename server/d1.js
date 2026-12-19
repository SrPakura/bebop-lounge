// Cliente mínimo de Cloudflare D1 vía API HTTP (sin wrangler, funciona desde Render).
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const DATABASE_ID = process.env.CLOUDFLARE_D1_DATABASE_ID || '';
const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';

export const d1Enabled = Boolean(ACCOUNT_ID && DATABASE_ID && API_TOKEN);

const ENDPOINT = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`;

export async function d1Query(sql, params = []) {
  if (!d1Enabled) throw new Error('D1 no configurado');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    const msg = body?.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
    throw new Error(`D1: ${msg}`);
  }
  return body.result?.[0]?.results ?? [];
}
