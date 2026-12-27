import { NextResponse } from "next/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowIp, tooMany } from "@/lib/rate";
import { consultarCep } from "@/lib/cep";
import { criarCobranca } from "@/lib/loja/mercadopago";

const txt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

// Pedido feito pelo cliente na vitrine (sem login). Limite por IP; o pedido é criado pelo servidor, que recalcula preços e frete.
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  if (!b) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  if (b.website) return NextResponse.json({ ok: true }); // robô: finge sucesso, não grava
  const slug = txt(b.slug, 40);
  const c = b.cliente ?? {};
  const cliente = {
    nome: txt(c.nome, 160), email: txt(c.email, 160), telefone: txt(c.telefone, 30), documento: txt(c.documento, 20),
    cep: txt(c.cep, 10), endereco: txt(c.endereco, 240), cidade: txt(c.cidade, 80), uf: txt(c.uf, 2).toUpperCase(),
  };
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
  if (cliente.nome.length < 2) return NextResponse.json({ error: "Informe o seu nome." }, { status: 400 });
  if (!cliente.telefone && !cliente.email) return NextResponse.json({ error: "Informe um telefone ou e-mail para contato." }, { status: 400 });
  if (cliente.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email)) return NextResponse.json({ error: "Confira o e-mail." }, { status: 400 });
  if (!cliente.endereco || !cliente.cidade || !/^[A-Z]{2}$/.test(cliente.uf) || cliente.cep.replace(/\D/g, "").length !== 8) return NextResponse.json({ error: "Preencha o endereço de entrega completo (CEP, endereço, cidade e UF)." }, { status: 400 });

  const itens = Array.isArray(b.itens) ? b.itens.slice(0, 50).map((i: { produto_id?: unknown; quantidade?: unknown }) => ({ produto_id: Number(i?.produto_id), quantidade: Number(i?.quantidade) })) : [];
  if (!itens.length || itens.some((i: { produto_id: number; quantidade: number }) => !Number.isInteger(i.produto_id) || i.produto_id <= 0 || !Number.isInteger(i.quantidade) || i.quantidade < 1 || i.quantidade > 99))
    return NextResponse.json({ error: "Seu carrinho está vazio ou com quantidades inválidas." }, { status: 400 });
  if (new Set(itens.map((i: { produto_id: number }) => i.produto_id)).size !== itens.length) return NextResponse.json({ error: "Há produtos repetidos no carrinho." }, { status: 400 });

  if (!(await allowIp(createAnonClient(), "loja-pedido", request, 8, 3600))) return tooMany();
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "A loja não está recebendo pedidos agora. Tente mais tarde." }, { status: 503 });

  // O frete é decidido pelo CEP consultado aqui no servidor, nunca por valores enviados pelo navegador.
  const end = await consultarCep(cliente.cep);
  if (!end) return NextResponse.json({ error: "Não encontramos este CEP. Confira os números." }, { status: 400 });
  const dados = { ...cliente, uf: end.uf, cidade: end.cidade, bairro: end.bairro, lat: end.lat, lng: end.lng };
  const { data, error } = await admin.rpc("loja_pedido_publico", { p_slug: slug, p_cliente: dados, p_itens: itens });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("loja_indisponivel")) return NextResponse.json({ error: "Esta loja não está disponível." }, { status: 404 });
    if (m.includes("estoque_insuficiente")) return NextResponse.json({ error: `Estoque insuficiente${m.includes(":") ? ` para ${m.split(":").slice(1).join(":").trim()}` : ""}. Atualize a página e ajuste o carrinho.` }, { status: 409 });
    if (m.includes("produto_indisponivel")) return NextResponse.json({ error: "Algum produto do carrinho não está mais disponível. Atualize a página." }, { status: 409 });
    return NextResponse.json({ error: "Não foi possível registrar o pedido agora. Tente de novo." }, { status: 500 });
  }
  const out = data as { token?: string; numero?: number } | null;
  const token = out?.token;
  if (!token) return NextResponse.json({ error: "Não foi possível registrar o pedido." }, { status: 500 });
  // Pagamento online (se a fábrica ativou): tenta já abrir o link. Se falhar, o cliente paga depois pela página do pedido.
  const cobranca = await criarCobranca(admin, { slug, token, origem: new URL(request.url).origin }).catch(() => ({ url: undefined }));
  return token ? NextResponse.json({ ok: true, token, numero: out?.numero, pagar_url: cobranca.url ?? null }) : NextResponse.json({ error: "Não foi possível registrar o pedido." }, { status: 500 });
}
