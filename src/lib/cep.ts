// Consulta de CEP (servidor): endereço e, quando existir, as coordenadas. Tenta a BrasilAPI e cai para o ViaCEP.
export type Endereco = { cep: string; logradouro: string; bairro: string; cidade: string; uf: string; lat: number | null; lng: number | null };

const BRASILAPI = process.env.CEP_BRASILAPI_URL ?? "https://brasilapi.com.br/api/cep/v2";
const VIACEP = process.env.CEP_VIACEP_URL ?? "https://viacep.com.br/ws";

async function buscar(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" }).catch(() => null);
  return r && r.ok ? await r.json().catch(() => null) : null;
}

const num = (v: unknown) => { const n = typeof v === "string" ? parseFloat(v) : (v as number); return typeof n === "number" && Number.isFinite(n) ? n : null; };

export async function consultarCep(cepBruto: string): Promise<Endereco | null> {
  const cep = cepBruto.replace(/\D/g, "");
  if (cep.length !== 8) return null;
  const a = await buscar(`${BRASILAPI}/${cep}`);
  if (a?.city && a?.state) {
    const c = a.location?.coordinates;
    return { cep, logradouro: a.street ?? "", bairro: a.neighborhood ?? "", cidade: a.city, uf: String(a.state).toUpperCase(), lat: num(c?.latitude), lng: num(c?.longitude) };
  }
  const v = await buscar(`${VIACEP}/${cep}/json/`);
  if (v && !v.erro && v.localidade && v.uf) return { cep, logradouro: v.logradouro ?? "", bairro: v.bairro ?? "", cidade: v.localidade, uf: String(v.uf).toUpperCase(), lat: null, lng: null };
  return null;
}
