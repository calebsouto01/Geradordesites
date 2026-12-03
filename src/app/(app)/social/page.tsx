"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataHora } from "@/lib/base/types";

type Conta = { usuario: string; nome: string | null; biografia: string | null; foto_url: string | null; seguidores: number | null; seguindo: number | null; publicacoes: number | null; token_expira_em: string; sincronizado_em: string };
type Post = { id: string; legenda: string | null; tipo: string | null; midia_url: string | null; miniatura_url: string | null; link: string | null; curtidas: number | null; comentarios: number | null; publicado_em: string | null };

const AVISOS: Record<string, [boolean, string]> = {
  conectado: [true, "Instagram conectado."],
  config: [false, "A conexão com o Instagram ainda não está configurada no servidor."],
  cancelado: [false, "A autorização foi cancelada no Instagram."],
  pedido: [false, "O pedido de conexão expirou ou não confere. Clique em conectar de novo."],
  em_uso: [false, "Essa conta do Instagram já está ligada a outro usuário."],
  falhou: [false, "Não foi possível conectar. Confira se a conta é profissional (comercial ou criador) e tente de novo."],
};

const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR"));
const TIPOS: Record<string, string> = { IMAGE: "Imagem", VIDEO: "Vídeo", CAROUSEL_ALBUM: "Carrossel" };

export default function Social() {
  const [supabase] = useState(createClient);
  const [conta, setConta] = useState<Conta | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState<[boolean, string] | null>(null);

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([
      supabase.from("instagram_contas").select("usuario, nome, biografia, foto_url, seguidores, seguindo, publicacoes, token_expira_em, sincronizado_em").maybeSingle(),
      supabase.from("instagram_posts").select("id, legenda, tipo, midia_url, miniatura_url, link, curtidas, comentarios, publicado_em").order("publicado_em", { ascending: false }).limit(24),
    ]);
    if (c.error || p.error) setAviso([false, "Não foi possível carregar os dados do Instagram. Atualize a página para tentar de novo."]);
    setConta((c.data as Conta | null) ?? null);
    setPosts((p.data as Post[]) ?? []);
    setLoaded(true);
  }, [supabase]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const chave = q.get("ok") ?? q.get("erro");
    if (chave && AVISOS[chave]) { setAviso(AVISOS[chave]); window.history.replaceState(null, "", "/social"); }
    load();
  }, [load]);

  async function chamar(method: "POST" | "DELETE", ok: string) {
    setBusy(true); setAviso(null);
    const res = await fetch("/api/instagram", { method }).catch(() => null);
    const out = await res?.json().catch(() => ({}));
    setAviso(res?.ok ? [true, ok] : [false, out?.error ?? "Não foi possível concluir. Tente de novo."]);
    await load();
    setBusy(false);
  }

  const vencida = conta ? new Date(conta.token_expira_em).getTime() <= Date.now() : false;

  return (
    <>
      <div className="pagehead">
        <h1>Social media</h1>
        <span className="mut">Conecte o Instagram para a IA conhecer o seu perfil. Nesta etapa o acesso é somente de leitura: nada é publicado.</span>
      </div>
      {aviso && <p className={aviso[0] ? "mut" : "err"} role="status">{aviso[1]}</p>}
      {!loaded && <p className="mut">Carregando…</p>}

      {loaded && !conta && (
        <div className="panel empty">
          <p>Nenhuma conta conectada. É preciso ter uma conta profissional (comercial ou criador) no Instagram.</p>
          {/* Navegação completa: a rota redireciona para o Instagram. */}
          <a className="botao" href="/api/instagram/connect">Conectar Instagram</a>
        </div>
      )}

      {loaded && conta && (
        <>
          <section className="panel igperfil">
            {conta.foto_url && <img src={conta.foto_url} alt="" width={64} height={64} referrerPolicy="no-referrer" />}
            <div className="iginfo">
              <h2>@{conta.usuario}</h2>
              {conta.nome && <span>{conta.nome}</span>}
              {conta.biografia && <p className="apresumo mut">{conta.biografia}</p>}
              <div className="igchips">
                <span className="chip"><b>{n(conta.seguidores)}</b> seguidores</span>
                <span className="chip"><b>{n(conta.seguindo)}</b> seguindo</span>
                <span className="chip"><b>{n(conta.publicacoes)}</b> publicações</span>
              </div>
              <span className="mut">Atualizado em {dataHora(conta.sincronizado_em)}</span>
              {vencida && <span className="err">A autorização venceu. Conecte a conta novamente.</span>}
              <div className="igacoes">
                {vencida ? <a className="botao" href="/api/instagram/connect">Reconectar</a> : <button disabled={busy} onClick={() => chamar("POST", "Dados atualizados.")}>{busy ? "Aguarde…" : "Atualizar dados"}</button>}
                <button className="ghost" disabled={busy} onClick={() => { if (confirm("Desconectar o Instagram? O token e as publicações guardadas serão apagados.")) chamar("DELETE", "Instagram desconectado."); }}>Desconectar</button>
              </div>
            </div>
          </section>

          {!posts.length ? <p className="empty">Nenhuma publicação encontrada.</p> : (
            <div className="iggrid">
              {posts.map((p) => {
                const img = p.tipo === "VIDEO" ? p.miniatura_url : p.midia_url;
                return (
                  <article key={p.id} className="panel igpost">
                    {img ? <img src={img} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className="igsem mut">{TIPOS[p.tipo ?? ""] ?? "Publicação"}</div>}
                    <p>{p.legenda ?? "Sem legenda"}</p>
                    <span className="mut">{n(p.curtidas)} curtidas · {n(p.comentarios)} comentários</span>
                    <span className="mut">{p.publicado_em ? dataHora(p.publicado_em) : ""}{p.link && <> · <a href={p.link} target="_blank" rel="noreferrer">ver no Instagram ↗</a></>}</span>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}
