import type { SupabaseClient } from "@supabase/supabase-js";
import { lerPerfil, lerPublicacoes } from "@/lib/instagram/api";

// Gravações com a chave de serviço (somente servidor). Quem chama garante que userId é o da sessão.
export class ContaEmUso extends Error {}

export async function registrar(admin: SupabaseClient, userId: string, acao: string, detalhe: string) {
  const { error } = await admin.from("historico_acoes").insert({ user_id: userId, modulo: "social", ator: "voce", acao, detalhe: detalhe.slice(0, 1000) });
  if (error) console.error("histórico:", error.code);
}

// Lê perfil e publicações no Instagram e substitui o que estava guardado.
export async function sincronizar(admin: SupabaseClient, userId: string, token: { token: string; expiraEm: string }) {
  const perfil = await lerPerfil(token.token);
  const posts = await lerPublicacoes(token.token);

  const { data: antes } = await admin.from("instagram_contas").select("ig_user_id").eq("user_id", userId).maybeSingle();
  const conta = await admin.from("instagram_contas").upsert({ user_id: userId, ...perfil, token_expira_em: token.expiraEm, sincronizado_em: new Date().toISOString() }, { onConflict: "user_id" });
  if (conta.error) {
    if (conta.error.code === "23505") throw new ContaEmUso();
    throw new Error(`conta: ${conta.error.code}`);
  }
  const chave = await admin.from("instagram_tokens").upsert({ user_id: userId, access_token: token.token, atualizado_em: new Date().toISOString() }, { onConflict: "user_id" });
  if (chave.error) throw new Error(`token: ${chave.error.code}`);

  const limpar = await admin.from("instagram_posts").delete().eq("user_id", userId);
  if (limpar.error) throw new Error(`publicações: ${limpar.error.code}`);
  if (posts.length) {
    const novos = await admin.from("instagram_posts").insert(posts.map((p) => ({ user_id: userId, ...p })));
    if (novos.error) throw new Error(`publicações: ${novos.error.code}`);
  }
  return { usuario: perfil.usuario, trocou: antes?.ig_user_id !== perfil.ig_user_id };
}
