import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { instagramConfigurado, trocarCodigo, urlDeRetorno, urlDoApp } from "@/lib/instagram/api";
import { ContaEmUso, registrar, sincronizar } from "@/lib/instagram/store";

// Retorno do Instagram: confere o pedido, troca o código por token e faz a primeira leitura.
export async function GET(request: NextRequest) {
  const app = urlDoApp(request);
  const voltar = (q: string) => {
    const res = NextResponse.redirect(`${app}/social?${q}`);
    res.cookies.set("ig_state", "", { path: "/api/instagram", maxAge: 0 });
    return res;
  };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(`${app}/login`);
  const admin = instagramConfigurado() ? createAdminClient() : null;
  if (!admin) return voltar("erro=config");

  const params = request.nextUrl.searchParams;
  const [state, dono] = (request.cookies.get("ig_state")?.value ?? "").split(".");
  if (!state || params.get("state") !== state || dono !== auth.user.id) return voltar("erro=pedido");
  if (params.get("error")) return voltar("erro=cancelado");
  const code = params.get("code");
  if (!code) return voltar("erro=pedido");

  try {
    const token = await trocarCodigo(code, urlDeRetorno(request));
    const { usuario } = await sincronizar(admin, auth.user.id, token);
    await registrar(admin, auth.user.id, "Instagram conectado", `@${usuario}`);
    return voltar("ok=conectado");
  } catch (e) {
    if (e instanceof ContaEmUso) return voltar("erro=em_uso");
    console.error("instagram callback:", e instanceof Error ? e.message : e);
    return voltar("erro=falhou");
  }
}
