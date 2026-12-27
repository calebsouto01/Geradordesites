import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import type { SiteEmpresa } from "@/lib/loja/publico";

export const dynamic = "force-dynamic";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function carregar(slug: string) {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return null;
  const { data } = await createAnonClient().rpc("loja_site", { p_slug: slug });
  return (data as SiteEmpresa | null) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await carregar((await params).slug);
  if (!s) return { title: "Página não encontrada", robots: { index: false } };
  const desc = s.descricao ?? s.sobre?.slice(0, 160) ?? `Conheça ${s.nome}`;
  return { title: s.titulo ? `${s.nome} · ${s.titulo}` : s.nome, description: desc, openGraph: { title: s.nome, description: desc, type: "website", locale: "pt_BR" } };
}

const soDigitos = (t: string) => t.replace(/\D/g, "");

export default async function SiteDaEmpresa({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const s = await carregar(slug);
  if (!s) notFound();
  const loja = `/online/${slug}`;
  const difs = (s.diferenciais ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6);
  const fone = s.whatsapp ? soDigitos(s.whatsapp) : "";
  const zap = fone.length >= 10 ? `https://wa.me/${fone.length <= 11 ? "55" + fone : fone}` : null;
  const insta = s.instagram ? s.instagram.replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, "") : "";
  const temContato = !!(s.endereco || s.horario || s.email || zap || insta);

  return (
    <>
      <header className="lv-topo">
        <a href="#inicio" className="lv-marca">{s.nome}</a>
        <nav className="lv-nav lv-nav-site" aria-label="Seções do site">
          {s.sobre && <a href="#sobre" className="lv-link">Sobre</a>}
          {s.loja_ativa && <a href="#loja" className="lv-link">Loja online</a>}
          {temContato && <a href="#contato" className="lv-link">Contato</a>}
        </nav>
        {s.loja_ativa && <Link href={loja} className="lv-carrinhobtn lv-sitebtn">Comprar online</Link>}
      </header>

      <main>
        <section id="inicio" className="lv-sitehero">
          <div className="lv-wrap">
            <h1>{s.titulo ?? s.nome}</h1>
            {s.descricao && <p>{s.descricao}</p>}
            <div className="lv-linha" style={{ marginTop: 18 }}>
              {s.loja_ativa && <Link href={loja} className="lv-btn lv-grande lv-auto">Conheça nossa loja online</Link>}
              {zap && <a href={zap} className="lv-btn lv-sec lv-grande lv-auto" target="_blank" rel="noreferrer">Falar no WhatsApp</a>}
            </div>
          </div>
        </section>

        {difs.length > 0 && (
          <section className="lv-wrap lv-secao" aria-label="Diferenciais">
            <ul className="lv-difs">{difs.map((d, i) => <li key={i}><span aria-hidden>✓</span>{d}</li>)}</ul>
          </section>
        )}

        {s.sobre && (
          <section id="sobre" className="lv-wrap lv-secao">
            <h2>Sobre a empresa</h2>
            <p className="lv-sobre">{s.sobre}</p>
          </section>
        )}

        {s.loja_ativa && (
          <section id="loja" className="lv-lojasecao">
            <div className="lv-wrap">
              <h2>Conheça nossa loja online</h2>
              <p className="lv-mut">Compre direto da fábrica, sem cadastro. Escolha os produtos, monte o carrinho e acompanhe seu pedido.</p>
              {s.destaques.length > 0 && (
                <div className="lv-grade" style={{ margin: "18px 0" }}>
                  {s.destaques.map((p) => (
                    <Link key={p.id} href={`${loja}?produto=${p.id}`} className="lv-produto lv-destaque">
                      <span className="lv-foto">{p.foto_url ? <img src={p.foto_url} alt={p.nome} loading="lazy" /> : <span className="lv-semfoto" aria-hidden>▤</span>}</span>
                      <span className="lv-info"><b>{p.nome}</b>{p.sob_encomenda && <span className="lv-tag">Sob encomenda</span>}<b className="lv-preco">{brl(p.preco_centavos)}</b></span>
                    </Link>
                  ))}
                </div>
              )}
              <Link href={loja} className="lv-btn lv-grande lv-auto">Visitar a loja online</Link>
            </div>
          </section>
        )}

        {temContato && (
          <section id="contato" className="lv-wrap lv-secao">
            <h2>Contato</h2>
            <ul className="lv-contato">
              {s.endereco && <li><b>Endereço</b><span>{s.endereco}</span></li>}
              {s.horario && <li><b>Atendimento</b><span>{s.horario}</span></li>}
              {zap && <li><b>WhatsApp</b><a className="lv-link" href={zap} target="_blank" rel="noreferrer">{s.whatsapp}</a></li>}
              {s.email && <li><b>E-mail</b><a className="lv-link" href={`mailto:${s.email}`}>{s.email}</a></li>}
              {insta && <li><b>Instagram</b><a className="lv-link" href={`https://instagram.com/${insta}`} target="_blank" rel="noreferrer">@{insta}</a></li>}
            </ul>
          </section>
        )}
      </main>
      <footer className="lv-rodape">© {new Date().getFullYear()} {s.nome}</footer>
    </>
  );
}
