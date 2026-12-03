import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { instagramConfigurado, urlDeAutorizacao, urlDeRetorno, urlDoApp } from "@/lib/instagram/api";

// Início da conexão: guarda um código de conferência no navegador e leva o usuário ao Instagram.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const app = urlDoApp(request);
  if (!auth.user) return NextResponse.redirect(`${app}/login`);
  if (!instagramConfigurado()) return NextResponse.redirect(new URL("/social?erro=config", request.url));

  // O retorno do Instagram cai no endereço oficial do app; o cookie precisa nascer nele.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  if (host !== new URL(app).host && !url.searchParams.has("oficial")) return NextResponse.redirect(`${app}/api/instagram/connect?oficial=1`);

  const state = randomUUID();
  const res = NextResponse.redirect(urlDeAutorizacao(urlDeRetorno(request), state));
  res.cookies.set("ig_state", `${state}.${auth.user.id}`, { httpOnly: true, sameSite: "lax", secure: app.startsWith("https://"), path: "/api/instagram", maxAge: 600 });
  return res;
}
