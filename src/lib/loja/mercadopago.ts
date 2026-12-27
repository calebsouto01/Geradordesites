import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Integração com o Mercado Pago (Checkout Pro). Só roda no servidor. A chave de cada fábrica fica em loja_pagamento_segredos.
export const MP_API = (process.env.MP_API_URL ?? "https://api.mercadopago.com").replace(/\/$/, "");

export async function mp(token: string, path: string, init?: { method?: string; body?: unknown; idempotencia?: string }) {
  const res = await fetch(`${MP_API}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.idempotencia ? { "X-Idempotency-Key": init.idempotencia } : {}) },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  }).catch(() => null);
  const json = res ? await res.json().catch(() => null) : null;
  return { ok: !!res && res.ok, status: res?.status ?? 0, json };
}

export const chaveValida = (t: string) => /^[A-Za-z0-9_-]{20,300}$/.test(t);

export async function credenciais(admin: SupabaseClient, donoId: string) {
  const { data } = await admin.from("loja_pagamento_segredos").select("mp_access_token, mp_webhook_secret").eq("dono_id", donoId).maybeSingle();
  return data ? { token: data.mp_access_token as string, segredo: (data.mp_webhook_secret as string | null) ?? null } : null;
}

type Ctx = { dono_id: string; loja: string; mp_ativo: boolean; pedido_id: number; numero: number; status: string; total_centavos: number; cliente_nome: string; cliente_email: string | null; pagamento_url: string | null };

// Cria (ou reaproveita) o link de pagamento do pedido. Falhar aqui nunca perde o pedido: o cliente ainda vê as instruções.
export async function criarCobranca(admin: SupabaseClient, o: { slug: string; token: string; origem: string }): Promise<{ url?: string; erro?: string }> {
  const { data } = await admin.rpc("loja_pagamento_contexto", { p_slug: o.slug, p_token: o.token });
  const c = data as Ctx | null;
  if (!c) return { erro: "Pedido não encontrado." };
  if (!c.mp_ativo) return { erro: "Pagamento online indisponível nesta loja." };
  if (c.status !== "recebido") return { erro: "Este pedido não está aguardando pagamento." };
  if (c.pagamento_url) return { url: c.pagamento_url };
  const cred = await credenciais(admin, c.dono_id);
  if (!cred) return { erro: "Pagamento online indisponível nesta loja." };

  const pedidoUrl = `${o.origem}/online/${o.slug}/pedido/${o.token}`;
  const r = await mp(cred.token, "/checkout/preferences", {
    method: "POST",
    idempotencia: `loja-${c.pedido_id}`,
    body: {
      items: [{ id: `pedido-${c.numero}`, title: `Pedido #${c.numero} - ${c.loja}`.slice(0, 250), quantity: 1, currency_id: "BRL", unit_price: c.total_centavos / 100 }],
      payer: { name: c.cliente_nome, ...(c.cliente_email ? { email: c.cliente_email } : {}) },
      external_reference: o.token,
      notification_url: `${o.origem}/api/loja/mercadopago/webhook?slug=${o.slug}`,
      back_urls: { success: pedidoUrl, pending: pedidoUrl, failure: pedidoUrl },
      auto_return: "approved",
      statement_descriptor: c.loja.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 22) || undefined,
    },
  });
  const url = r.json?.init_point as string | undefined;
  if (!r.ok || !url) return { erro: "Não foi possível abrir o pagamento agora. Tente de novo em instantes." };
  await admin.rpc("loja_guardar_cobranca", { p_pedido: c.pedido_id, p_url: url, p_ref: String(r.json?.id ?? "") });
  return { url };
}

// Confere a assinatura do aviso (quando a fábrica cadastrou a chave secreta do webhook). Formato do Mercado Pago:
// cabeçalho x-signature "ts=...,v1=..." sobre "id:<id>;request-id:<x-request-id>;ts:<ts>;".
export function assinaturaOk(segredo: string, o: { xSignature: string | null; xRequestId: string | null; dataId: string }) {
  if (!o.xSignature) return false;
  const partes = Object.fromEntries(o.xSignature.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  if (!partes.ts || !partes.v1) return false;
  const id = /^[a-z0-9]+$/i.test(o.dataId) ? o.dataId.toLowerCase() : o.dataId;
  const esperado = createHmac("sha256", segredo).update(`id:${id};request-id:${o.xRequestId ?? ""};ts:${partes.ts};`).digest("hex");
  const a = Buffer.from(esperado), b = Buffer.from(partes.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
