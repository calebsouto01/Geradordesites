import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import type { SiteEmpresa } from "@/lib/loja/publico";
import { blocosDeLegado, hrefDestino, normalizar, urlImagem, type Bloco } from "@/lib/loja/site";
import FormOrcamento from "@/components/loja-virtual/FormOrcamento";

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
  const hero = normalizar(s.blocos).find((b) => b.tipo === "hero");
  const titulo = hero?.titulo || s.titulo;
  const desc = hero?.texto || s.descricao || s.sobre?.slice(0, 160) || `Conheça ${s.nome}`;
  return { title: titulo ? `${s.nome} · ${titulo}` : s.nome, description: desc.slice(0, 200), openGraph: { title: s.nome, description: desc.slice(0, 200), type: "website", locale: "pt_BR", images: hero?.imagem && urlImagem(hero.imagem) ? [urlImagem(hero.imagem)] : undefined } };
}

type Ctx = { slug: string; whatsapp: string | null; nome: string; destaques: SiteEmpresa["destaques"] };

function Botao({ texto, destino, ctx, sec }: { texto: string; destino: string; ctx: Ctx; sec?: boolean }) {
  const href = hrefDestino(destino, ctx);
  if (!texto || !href) return null;
  const cls = `lv-btn lv-grande lv-auto${sec ? " lv-sec" : ""}`;
  return href.startsWith("/") ? <Link href={href} className={cls}>{texto}</Link> : <a href={href} className={cls} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{texto}</a>;
}

function Cabecalho({ b }: { b: Bloco }) {
  if (!b.etiqueta && !b.titulo && !b.texto) return null;
  return (
    <header className="lv-cab">
      {b.etiqueta && <p className="lv-etq">{b.etiqueta}</p>}
      {b.titulo && <h2>{b.titulo}</h2>}
      {b.texto && b.tipo !== "texto" && <p className="lv-mut lv-sobre">{b.texto}</p>}
    </header>
  );
}

function Foto({ src, alt }: { src: string; alt: string }) {
  const u = urlImagem(src);
  return <span className="lv-foto">{u ? <img src={u} alt={alt} loading="lazy" /> : <span className="lv-semfoto" aria-hidden>▤</span>}</span>;
}

function Secao({ b, ctx }: { b: Bloco; ctx: Ctx }) {
  const tags = (t: string) => t.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8);
  switch (b.tipo) {
    case "hero": {
      const img = urlImagem(b.imagem);
      return (
        <section id={b.id} className="lv-sitehero" style={img ? { backgroundImage: `linear-gradient(135deg, rgba(8,10,24,.82), rgba(8,10,24,.45)), url("${img}")` } : undefined}>
          <div className="lv-wrap">
            {b.etiqueta && <p className="lv-etq lv-etq-claro">{b.etiqueta}</p>}
            <h1>{b.titulo || ctx.nome}</h1>
            {b.texto && <p>{b.texto}</p>}
            <div className="lv-linha" style={{ marginTop: 18 }}>
              <Botao texto={b.botao1Texto} destino={b.botao1Destino} ctx={ctx} />
              <Botao texto={b.botao2Texto} destino={b.botao2Destino} ctx={ctx} sec />
            </div>
            {b.numeros.some((n) => n.valor) && <ul className="lv-numeros">{b.numeros.filter((n) => n.valor).map((n, i) => <li key={i}><b>{n.valor}</b><span>{n.rotulo}</span></li>)}</ul>}
          </div>
        </section>
      );
    }
    case "passos":
      return (
        <section id={b.id} className="lv-wrap lv-secao"><Cabecalho b={b} />
          <ol className="lv-passos">{b.itens.map((i, k) => (
            <li key={k}>{i.imagem && <Foto src={i.imagem} alt={i.titulo} />}<span className="lv-n">{k + 1}</span><h3>{i.titulo}</h3>{i.texto && <p>{i.texto}</p>}</li>
          ))}</ol>
        </section>
      );
    case "cartoes":
      return (
        <section id={b.id} className="lv-wrap lv-secao"><Cabecalho b={b} />
          <div className="lv-grade lv-cartoes">{b.itens.map((i, k) => (
            <article key={k} className="lv-produto"><Foto src={i.imagem} alt={i.titulo} />
              <div className="lv-info"><h3>{i.titulo}</h3>{i.texto && <p className="lv-mut" style={{ margin: 0 }}>{i.texto}</p>}
                {tags(i.tags).length > 0 && <ul className="lv-tags">{tags(i.tags).map((t) => <li key={t}>{t}</li>)}</ul>}
                <span style={{ marginTop: "auto" }}><Botao texto={i.botaoTexto} destino={i.botaoDestino} ctx={ctx} /></span>
              </div>
            </article>
          ))}</div>
        </section>
      );
    case "galeria":
      return (
        <section id={b.id} className="lv-wrap lv-secao"><Cabecalho b={b} />
          <div className="lv-galeria">{b.itens.map((i, k) => (
            <figure key={k}><Foto src={i.imagem} alt={i.titulo} />{i.titulo && <figcaption>{i.titulo}</figcaption>}</figure>
          ))}</div>
        </section>
      );
    case "historia":
      return (
        <section id={b.id} className="lv-wrap lv-secao"><Cabecalho b={b} />
          <div className="lv-hist">
            <ol className="lv-tempo">{b.itens.map((i, k) => <li key={k}><h3>{i.titulo}</h3>{i.texto && <p>{i.texto}</p>}</li>)}</ol>
            {b.numeros.some((n) => n.valor) && <ul className="lv-numeros lv-numeros-claro">{b.numeros.filter((n) => n.valor).map((n, i) => <li key={i}><b>{n.valor}</b><span>{n.rotulo}</span></li>)}</ul>}
          </div>
        </section>
      );
    case "texto": {
      const u = urlImagem(b.imagem);
      return (
        <section id={b.id} className="lv-wrap lv-secao">
          <div className={u ? "lv-duascol" : undefined}>
            <div><Cabecalho b={{ ...b, texto: "" }} />{b.texto && <p className="lv-sobre">{b.texto}</p>}<div style={{ marginTop: 14 }}><Botao texto={b.botao1Texto} destino={b.botao1Destino} ctx={ctx} /></div></div>
            {u && <img src={u} alt={b.titulo} className="lv-imglado" loading="lazy" />}
          </div>
        </section>
      );
    }
    case "lista":
      return (
        <section id={b.id} className="lv-wrap lv-secao"><Cabecalho b={b} />
          <ul className="lv-difs">{b.itens.filter((i) => i.titulo).map((i, k) => <li key={k}><span aria-hidden>✓</span>{i.titulo}</li>)}</ul>
        </section>
      );
    case "loja":
      return ctx.destaques.length === 0 && !b.titulo ? null : (
        <section id={b.id} className="lv-lojasecao">
          <div className="lv-wrap"><Cabecalho b={b} />
            {b.mostrarProdutos && ctx.destaques.length > 0 && (
              <div className="lv-grade" style={{ margin: "18px 0" }}>
                {ctx.destaques.map((p) => (
                  <Link key={p.id} href={`/online/${ctx.slug}?produto=${p.id}`} className="lv-produto lv-destaque">
                    <Foto src={p.foto_url ?? ""} alt={p.nome} />
                    <span className="lv-info"><b>{p.nome}</b>{p.sob_encomenda && <span className="lv-tag">Sob encomenda</span>}<b className="lv-preco">{brl(p.preco_centavos)}</b></span>
                  </Link>
                ))}
              </div>
            )}
            <Link href={`/online/${ctx.slug}`} className="lv-btn lv-grande lv-auto">{b.botao1Texto || "Visitar a loja online"}</Link>
          </div>
        </section>
      );
    case "contato": {
      const zapNum = b.whatsapp || ctx.whatsapp || "";
      const zap = hrefDestino("whatsapp", { slug: ctx.slug, whatsapp: zapNum });
      const insta = b.instagram.replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, "");
      return (
        <section id={b.id} className="lv-wrap lv-secao"><Cabecalho b={b} />
          <div className={b.formulario && zap ? "lv-duascol lv-topo-alto" : undefined}>
            <ul className="lv-contato">
              {b.endereco && <li><b>Endereço</b><span>{b.endereco}</span></li>}
              {b.horario && <li><b>Atendimento</b><span>{b.horario}</span></li>}
              {zap && <li><b>WhatsApp</b><a className="lv-link" href={zap} target="_blank" rel="noreferrer">{zapNum}</a></li>}
              {b.email && <li><b>E-mail</b><a className="lv-link" href={`mailto:${b.email}`}>{b.email}</a></li>}
              {insta && <li><b>Instagram</b><a className="lv-link" href={`https://instagram.com/${insta}`} target="_blank" rel="noreferrer">@{insta}</a></li>}
            </ul>
            {b.formulario && zap && <FormOrcamento whatsapp={zapNum} empresa={ctx.nome} />}
          </div>
        </section>
      );
    }
    case "chamada":
      return (
        <section id={b.id} className="lv-chamada"><div className="lv-wrap">
          {b.titulo && <h2>{b.titulo}</h2>}{b.texto && <p>{b.texto}</p>}
          <div className="lv-linha" style={{ justifyContent: "center" }}><Botao texto={b.botao1Texto} destino={b.botao1Destino} ctx={ctx} /><Botao texto={b.botao2Texto} destino={b.botao2Destino} ctx={ctx} sec /></div>
        </div></section>
      );
  }
}

export default async function SiteDaEmpresa({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const s = await carregar(slug);
  if (!s) notFound();
  let blocos = normalizar(s.blocos);
  if (!blocos.length) blocos = blocosDeLegado(s);
  const ativos = blocos.filter((b) => b.ativo);
  const ctx: Ctx = { slug, whatsapp: s.whatsapp, nome: s.nome, destaques: s.destaques };
  const menu = ativos.filter((b) => b.menu.trim());
  const cor = s.cor && /^#[0-9a-fA-F]{6}$/.test(s.cor) ? s.cor : null;
  const style = cor ? ({ "--lv-acc": cor, "--lv-acc2": `color-mix(in srgb, ${cor} 82%, #000)` } as React.CSSProperties) : undefined;
  const temLoja = s.loja_ativa;

  return (
    <div style={style} className="lv-site">
      <header className="lv-topo">
        <a href={`#${ativos[0]?.id ?? ""}`} className="lv-marca">{s.nome}</a>
        <nav className="lv-nav lv-nav-site" aria-label="Seções do site">{menu.map((b) => <a key={b.id} href={`#${b.id}`} className="lv-link">{b.menu}</a>)}</nav>
        {temLoja && <Link href={`/online/${slug}`} className="lv-carrinhobtn lv-sitebtn">Comprar online</Link>}
      </header>
      <main>{ativos.map((b) => <Secao key={b.id} b={b} ctx={ctx} />)}</main>
      <footer className="lv-rodape">© {new Date().getFullYear()} {s.nome}</footer>
    </div>
  );
}
