import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assinaturaOk, credenciais, mp } from "@/lib/loja/mercadopago";

// Aviso do Mercado Pago. Não confiamos no conteúdo do aviso: consultamos o pagamento na conta da fábrica e só então damos baixa.
async function tratar(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug") ?? "";
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return NextResponse.json({ ok: true });
  const corpo = request.method === "POST" ? await request.json().catch(() => null) : null;
  const tipo = String(corpo?.type ?? corpo?.topic ?? url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "");
  const dataId = String(corpo?.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "");
  if (!tipo.startsWith("payment") || !/^[0-9]{3,20}$/.test(dataId)) return NextResponse.json({ ok: true }); // outros tipos de aviso: ignorados

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "indisponível" }, { status: 503 });
  const { data: loja } = await admin.from("loja_config").select("dono_id").eq("slug", slug).maybeSingle();
  if (!loja) return NextResponse.json({ ok: true });
  const cred = await credenciais(admin, loja.dono_id as string);
  if (!cred) return NextResponse.json({ ok: true });

  if (cred.segredo && !assinaturaOk(cred.segredo, { xSignature: request.headers.get("x-signature"), xRequestId: request.headers.get("x-request-id"), dataId }))
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });

  const p = await mp(cred.token, `/v1/payments/${dataId}`);
  if (!p.ok || !p.json) return NextResponse.json({ error: "consulta falhou" }, { status: 502 }); // o Mercado Pago tenta de novo
  const ref = String(p.json.external_reference ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(ref)) return NextResponse.json({ ok: true });
  const valor = Math.round(Number(p.json.transaction_amount) * 100);
  const { error } = await admin.rpc("loja_registrar_pagamento", {
    p_dono: loja.dono_id, p_token: ref, p_provedor: "mercadopago", p_codigo: String(p.json.id ?? dataId), p_status: String(p.json.status ?? "unknown"), p_valor_centavos: Number.isFinite(valor) ? valor : 0,
  });
  if (error) return NextResponse.json({ error: "falha ao registrar" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export const POST = tratar;
export const GET = tratar;
