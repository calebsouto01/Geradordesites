import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { chaveValida, mp } from "@/lib/loja/mercadopago";

// Tela "Vitrine": conectar, consultar e remover a chave do Mercado Pago. Só o dono da loja. A chave nunca volta para o navegador.
async function dono() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("loja_config").select("slug").eq("dono_id", user.id).maybeSingle();
  return data ? { id: user.id, slug: data.slug as string } : null;
}

export async function GET(request: Request) {
  const d = await dono();
  if (!d) return NextResponse.json({ error: "Configure a vitrine primeiro." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Servidor sem chave de serviço configurada." }, { status: 503 });
  const { data } = await admin.from("loja_pagamento_segredos").select("mp_conta, mp_webhook_secret").eq("dono_id", d.id).maybeSingle();
  return NextResponse.json({ conectado: !!data, conta: data?.mp_conta ?? null, temSegredoWebhook: !!data?.mp_webhook_secret, webhookUrl: `${new URL(request.url).origin}/api/loja/mercadopago/webhook?slug=${d.slug}` });
}

export async function POST(request: Request) {
  const d = await dono();
  if (!d) return NextResponse.json({ error: "Configure a vitrine primeiro." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Servidor sem chave de serviço configurada." }, { status: 503 });
  const b = await request.json().catch(() => null);
  const token = String(b?.token ?? "").trim();
  const segredo = b?.webhookSecret === undefined ? undefined : String(b.webhookSecret).trim();
  const { data: atual } = await admin.from("loja_pagamento_segredos").select("mp_access_token, mp_conta").eq("dono_id", d.id).maybeSingle();
  if (!token && !atual) return NextResponse.json({ error: "Cole a chave de acesso (Access Token) do Mercado Pago." }, { status: 400 });
  if (token && !chaveValida(token)) return NextResponse.json({ error: "A chave não parece válida. Copie o Access Token inteiro, sem espaços." }, { status: 400 });
  if (segredo && segredo.length > 200) return NextResponse.json({ error: "A chave secreta do webhook está longa demais." }, { status: 400 });

  let conta = atual?.mp_conta ?? null;
  const usar = token || (atual!.mp_access_token as string);
  if (token) {
    const r = await mp(token, "/users/me");
    if (!r.ok) return NextResponse.json({ error: r.status === 401 || r.status === 403 ? "O Mercado Pago recusou esta chave. Confira se copiou o Access Token da aplicação." : "Não foi possível falar com o Mercado Pago agora. Tente de novo." }, { status: 400 });
    conta = [r.json?.nickname, r.json?.email, r.json?.id ? `#${r.json.id}` : ""].filter(Boolean).join(" · ") || "Conta conectada";
  }
  const { error } = await admin.from("loja_pagamento_segredos").upsert({
    dono_id: d.id, mp_access_token: usar, mp_conta: conta, updated_at: new Date().toISOString(),
    ...(segredo !== undefined ? { mp_webhook_secret: segredo || null } : {}),
  }, { onConflict: "dono_id" });
  if (error) return NextResponse.json({ error: "Não foi possível guardar a chave. Tente de novo." }, { status: 500 });
  return NextResponse.json({ ok: true, conta });
}

export async function DELETE() {
  const d = await dono();
  if (!d) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Servidor sem chave de serviço configurada." }, { status: 503 });
  await admin.from("loja_pagamento_segredos").delete().eq("dono_id", d.id);
  await (await createClient()).from("loja_config").update({ mp_ativo: false }).eq("dono_id", d.id);
  return NextResponse.json({ ok: true });
}
