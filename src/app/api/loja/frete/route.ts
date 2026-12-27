import { NextResponse } from "next/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowIp, tooMany } from "@/lib/rate";
import { consultarCep } from "@/lib/cep";

// Cotação de frete e promoção pelo CEP (público, com limite por IP). O valor que vale é sempre recalculado ao fechar o pedido.
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const slug = String(b?.slug ?? "").slice(0, 40);
  if (!b || !/^[a-z0-9-]{3,40}$/.test(slug)) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
  const itens = Array.isArray(b.itens) ? b.itens.slice(0, 50).map((i: { produto_id?: unknown; quantidade?: unknown }) => ({ produto_id: Number(i?.produto_id), quantidade: Number(i?.quantidade) })) : [];
  if (!itens.length || itens.some((i: { produto_id: number; quantidade: number }) => !Number.isInteger(i.produto_id) || !Number.isInteger(i.quantidade) || i.quantidade < 1 || i.quantidade > 99))
    return NextResponse.json({ error: "Carrinho inválido." }, { status: 400 });

  if (!(await allowIp(createAnonClient(), "loja-frete", request, 60, 3600))) return tooMany();
  const end = await consultarCep(String(b.cep ?? ""));
  if (!end) return NextResponse.json({ error: "Não encontramos este CEP. Confira os números." }, { status: 404 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Cálculo indisponível agora." }, { status: 503 });

  const { data, error } = await admin.rpc("loja_cotar_entrega", { p_slug: slug, p_itens: itens, p_cliente: { uf: end.uf, cidade: end.cidade, bairro: end.bairro, lat: end.lat, lng: end.lng } });
  if (error || !data) return NextResponse.json({ error: "Não foi possível calcular o frete agora." }, { status: 500 });
  return NextResponse.json({ endereco: { logradouro: end.logradouro, bairro: end.bairro, cidade: end.cidade, uf: end.uf }, cotacao: data });
}
