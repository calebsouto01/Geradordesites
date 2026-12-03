import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowUser, tooMany } from "@/lib/rate";
import { ErroInstagram, renovarToken } from "@/lib/instagram/api";
import { registrar, sincronizar } from "@/lib/instagram/store";

const DIA = 86_400_000;
const erro = (msg: string, status: number) => NextResponse.json({ error: msg }, { status });

async function contexto() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  return { supabase, user: auth.user, admin: createAdminClient() };
}

// Atualiza perfil e publicações; renova o token quando falta menos de 30 dias para vencer.
export async function POST() {
  const { supabase, user, admin } = await contexto();
  if (!user) return erro("Faça login para continuar.", 401);
  if (!admin) return erro("A conexão com o Instagram ainda não está configurada.", 503);
  if (!(await allowUser(supabase, "instagram_sync", 6, 60))) return tooMany();

  const [{ data: conta }, { data: chave }] = await Promise.all([
    admin.from("instagram_contas").select("token_expira_em").eq("user_id", user.id).maybeSingle(),
    admin.from("instagram_tokens").select("access_token, atualizado_em").eq("user_id", user.id).maybeSingle(),
  ]);
  if (!conta || !chave) return erro("Nenhuma conta do Instagram conectada.", 404);
  const expira = new Date(conta.token_expira_em).getTime();
  if (expira <= Date.now()) return erro("A autorização venceu. Conecte o Instagram novamente.", 409);

  try {
    let token = { token: chave.access_token as string, expiraEm: conta.token_expira_em as string };
    if (expira - Date.now() < 30 * DIA && Date.now() - new Date(chave.atualizado_em).getTime() > DIA) {
      token = await renovarToken(token.token).catch(() => token);
    }
    await sincronizar(admin, user.id, token);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("instagram sync:", e instanceof Error ? e.message : e);
    return erro(e instanceof ErroInstagram ? "O Instagram não respondeu como esperado. Se persistir, conecte a conta novamente." : "Não foi possível salvar os dados.", 502);
  }
}

// Desconecta: apaga o token, a conta e as publicações guardadas.
export async function DELETE() {
  const { user, admin } = await contexto();
  if (!user) return erro("Faça login para continuar.", 401);
  if (!admin) return erro("A conexão com o Instagram ainda não está configurada.", 503);
  const { data, error } = await admin.from("instagram_contas").delete().eq("user_id", user.id).select("usuario");
  if (error) return erro("Não foi possível desconectar.", 500);
  if (data?.length) await registrar(admin, user.id, "Instagram desconectado", `@${data[0].usuario}`);
  return NextResponse.json({ ok: true });
}
