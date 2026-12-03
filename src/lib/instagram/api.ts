// Instagram API com Login do Instagram (somente servidor). Nunca registre URLs ou respostas: elas levam o token.
const AUTH = "https://www.instagram.com/oauth/authorize";
const OAUTH = "https://api.instagram.com/oauth/access_token";
const GRAPH = "https://graph.instagram.com";
const VERSAO = "v27.0";

// Nesta etapa só leitura. A permissão de publicar entra quando a publicação for construída.
export const ESCOPOS = ["instagram_business_basic"];

export const instagramConfigurado = () => Boolean(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET && process.env.SUPABASE_SERVICE_ROLE_KEY);

export const urlDoApp = (request: Request) => (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
export const urlDeRetorno = (request: Request) => `${urlDoApp(request)}/api/instagram/callback`;

export function urlDeAutorizacao(redirect: string, state: string) {
  return `${AUTH}?${new URLSearchParams({ client_id: process.env.INSTAGRAM_APP_ID!, redirect_uri: redirect, response_type: "code", scope: ESCOPOS.join(","), state, enable_fb_login: "false", force_reauth: "true" })}`;
}

export class ErroInstagram extends Error {}

type Json = Record<string, unknown>;

async function ler(url: string, init?: RequestInit): Promise<Json> {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const json = (await res.json().catch(() => null)) as Json | null;
  if (!res.ok || !json) {
    const e = (json?.error ?? json ?? {}) as { code?: number; message?: string; error_message?: string };
    throw new ErroInstagram(`${res.status} ${e.code ?? ""} ${e.message ?? e.error_message ?? "resposta inválida"}`.slice(0, 300));
  }
  return json;
}

// A documentação mostra algumas respostas dentro de "data": [ ... ] e outras soltas.
const primeiro = (j: Json) => (Array.isArray(j.data) ? (j.data[0] as Json | undefined) ?? {} : j);

function token(j: Json) {
  if (typeof j.access_token !== "string" || !j.access_token) throw new ErroInstagram("resposta sem token");
  const segundos = Number(j.expires_in) || 3600;
  return { token: j.access_token, expiraEm: new Date(Date.now() + segundos * 1000).toISOString() };
}

// Código de autorização → token curto → token de longa duração (cerca de 60 dias).
export async function trocarCodigo(code: string, redirect: string) {
  const curto = primeiro(await ler(OAUTH, { method: "POST", body: new URLSearchParams({ client_id: process.env.INSTAGRAM_APP_ID!, client_secret: process.env.INSTAGRAM_APP_SECRET!, grant_type: "authorization_code", redirect_uri: redirect, code: code.replace(/#_$/, "") }) }));
  const { token: t } = token(curto);
  return token(await ler(`${GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: process.env.INSTAGRAM_APP_SECRET!, access_token: t })}`));
}

export async function renovarToken(atual: string) {
  return token(await ler(`${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: atual })}`));
}

const texto = (v: unknown, max: number) => (typeof v === "string" && v ? v.slice(0, max) : null);
const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const link = (v: unknown) => (typeof v === "string" && v.startsWith("https://") ? v : null);

export async function lerPerfil(t: string) {
  const p = primeiro(await ler(`${GRAPH}/${VERSAO}/me?${new URLSearchParams({ fields: "user_id,username,name,account_type,biography,profile_picture_url,followers_count,follows_count,media_count", access_token: t })}`));
  const id = String(p.user_id ?? p.id ?? "");
  if (!/^[0-9]{3,40}$/.test(id) || typeof p.username !== "string") throw new ErroInstagram("perfil incompleto");
  return { ig_user_id: id, usuario: p.username, nome: texto(p.name, 200), tipo: texto(p.account_type, 40), biografia: texto(p.biography, 1000), foto_url: link(p.profile_picture_url), seguidores: numero(p.followers_count), seguindo: numero(p.follows_count), publicacoes: numero(p.media_count) };
}

export async function lerPublicacoes(t: string, limite = 24) {
  const j = await ler(`${GRAPH}/${VERSAO}/me/media?${new URLSearchParams({ fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count", limit: String(limite), access_token: t })}`);
  return (Array.isArray(j.data) ? (j.data as Json[]) : []).filter((m) => typeof m.id === "string").map((m) => ({
    id: m.id as string, legenda: texto(m.caption, 2200), tipo: texto(m.media_type, 40), midia_url: link(m.media_url), miniatura_url: link(m.thumbnail_url), link: link(m.permalink),
    curtidas: numero(m.like_count), comentarios: numero(m.comments_count), publicado_em: typeof m.timestamp === "string" && !Number.isNaN(Date.parse(m.timestamp)) ? new Date(m.timestamp).toISOString() : null,
  }));
}
