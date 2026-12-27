import { NextResponse } from "next/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowIp, tooMany } from "@/lib/rate";
import { criarCobranca } from "@/lib/loja/mercadopago";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Pagar agora": devolve o link de pagamento do pedido (o código secreto do pedido é a chave).
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const slug = String(b?.slug ?? ""), token = String(b?.token ?? "");
  if (!/^[a-z0-9-]{3,40}$/.test(slug) || !UUID.test(token)) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  if (!(await allowIp(createAnonClient(), "loja-pagar", request, 30, 3600))) return tooMany();
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Pagamento indisponível agora." }, { status: 503 });
  const r = await criarCobranca(admin, { slug, token, origem: new URL(request.url).origin });
  return r.url ? NextResponse.json({ url: r.url }) : NextResponse.json({ error: r.erro }, { status: 409 });
}
