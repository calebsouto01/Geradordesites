import { NextResponse } from "next/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowIp, tooMany } from "@/lib/rate";

// Consulta de pedido pelo cliente: número + telefone ou e-mail usados no pedido. Limite baixo por IP contra tentativas em série.
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const slug = String(b?.slug ?? "").slice(0, 40);
  const numero = Number(String(b?.numero ?? "").replace(/\D/g, ""));
  const contato = String(b?.contato ?? "").trim().slice(0, 160);
  if (!b || !/^[a-z0-9-]{3,40}$/.test(slug)) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
  if (!Number.isInteger(numero) || numero <= 0 || numero > 2147483647) return NextResponse.json({ error: "Informe o número do pedido (só números)." }, { status: 400 });
  if (!contato) return NextResponse.json({ error: "Informe o telefone ou e-mail usado no pedido." }, { status: 400 });

  if (!(await allowIp(createAnonClient(), "loja-consulta", request, 15, 3600))) return tooMany();
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Consulta indisponível agora. Tente mais tarde." }, { status: 503 });
  const { data, error } = await admin.rpc("loja_buscar_pedido", { p_slug: slug, p_numero: numero, p_contato: contato });
  if (error) return NextResponse.json({ error: "Não foi possível consultar agora. Tente de novo." }, { status: 500 });
  const r = data as { token?: string; numero?: number } | null;
  // Mesma resposta para "pedido não existe" e "contato não confere": não revela quais números existem.
  if (!r?.token) return NextResponse.json({ error: "Não encontramos um pedido com estes dados. Confira o número e o telefone ou e-mail usados na compra." }, { status: 404 });
  return NextResponse.json({ ok: true, token: r.token, numero: r.numero });
}
