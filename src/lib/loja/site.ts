// Site da empresa montado por seções editáveis (banner, fotos, textos...). Compartilhado entre o editor (painel) e a página pública.
export type Tipo = "hero" | "passos" | "cartoes" | "galeria" | "historia" | "texto" | "lista" | "loja" | "contato" | "chamada";
export type Item = { titulo: string; texto: string; imagem: string; tags: string; botaoTexto: string; botaoDestino: string };
export type Numero = { valor: string; rotulo: string };
export type Bloco = {
  id: string; tipo: Tipo; ativo: boolean; menu: string;
  etiqueta: string; titulo: string; texto: string; imagem: string;
  botao1Texto: string; botao1Destino: string; botao2Texto: string; botao2Destino: string;
  itens: Item[]; numeros: Numero[];
  endereco: string; horario: string; whatsapp: string; email: string; instagram: string; formulario: boolean; mostrarProdutos: boolean;
};

export const TIPOS: Record<Tipo, { nome: string; ajuda: string }> = {
  hero: { nome: "Banner principal", ajuda: "Topo do site: banner com imagem, título, botões e números de destaque." },
  passos: { nome: "Etapas / como funciona", ajuda: "Sequência de etapas, cada uma com título, texto e foto (ex.: da jazida ao produto)." },
  cartoes: { nome: "Produtos e serviços", ajuda: "Cartões com foto, título, texto, etiquetas e botão." },
  galeria: { nome: "Galeria de fotos", ajuda: "Fotos da operação, da fábrica ou dos produtos, com legenda." },
  historia: { nome: "Nossa história", ajuda: "Linha do tempo com marcos e números da empresa." },
  texto: { nome: "Texto com imagem", ajuda: "Título, texto corrido e uma imagem ao lado (ex.: Sobre a empresa)." },
  lista: { nome: "Lista de destaques", ajuda: "Lista curta: diferenciais, setores atendidos, certificações." },
  loja: { nome: "Conheça nossa loja online", ajuda: "Chamada para a loja, com os produtos em destaque." },
  contato: { nome: "Contato e orçamento", ajuda: "Endereço, horário, telefone e formulário que abre o WhatsApp com o pedido pronto." },
  chamada: { nome: "Chamada final", ajuda: "Faixa de destaque com título e botões (ex.: Peça seu orçamento)." },
};

export const novoId = () => "b" + Math.random().toString(36).slice(2, 8);
const L = { s: (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : ""), b: (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d) };

export const itemVazio = (): Item => ({ titulo: "", texto: "", imagem: "", tags: "", botaoTexto: "", botaoDestino: "loja" });

export function blocoVazio(tipo: Tipo): Bloco {
  return { id: novoId(), tipo, ativo: true, menu: "", etiqueta: "", titulo: "", texto: "", imagem: "", botao1Texto: "", botao1Destino: "loja", botao2Texto: "", botao2Destino: "whatsapp", itens: [], numeros: [], endereco: "", horario: "", whatsapp: "", email: "", instagram: "", formulario: false, mostrarProdutos: true };
}

// Aceita qualquer coisa vinda do banco e devolve blocos seguros (tipos, tamanhos e quantidades limitados).
export function normalizar(entrada: unknown): Bloco[] {
  if (!Array.isArray(entrada)) return [];
  const tipos = Object.keys(TIPOS);
  return entrada.slice(0, 30).flatMap((raw): Bloco[] => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    if (typeof r.tipo !== "string" || !tipos.includes(r.tipo)) return [];
    const b = blocoVazio(r.tipo as Tipo);
    b.id = /^[a-z0-9]{3,12}$/.test(String(r.id)) ? String(r.id) : b.id;
    b.ativo = L.b(r.ativo, true); b.menu = L.s(r.menu, 30); b.etiqueta = L.s(r.etiqueta, 60); b.titulo = L.s(r.titulo, 160); b.texto = L.s(r.texto, 3000); b.imagem = L.s(r.imagem, 500);
    b.botao1Texto = L.s(r.botao1Texto, 40); b.botao1Destino = L.s(r.botao1Destino, 300) || "loja"; b.botao2Texto = L.s(r.botao2Texto, 40); b.botao2Destino = L.s(r.botao2Destino, 300) || "whatsapp";
    b.endereco = L.s(r.endereco, 240); b.horario = L.s(r.horario, 160); b.whatsapp = L.s(r.whatsapp, 30); b.email = L.s(r.email, 160); b.instagram = L.s(r.instagram, 60);
    b.formulario = L.b(r.formulario, false); b.mostrarProdutos = L.b(r.mostrarProdutos, true);
    if (Array.isArray(r.itens)) b.itens = r.itens.slice(0, 24).map((i) => { const o = (i ?? {}) as Record<string, unknown>; return { titulo: L.s(o.titulo, 120), texto: L.s(o.texto, 800), imagem: L.s(o.imagem, 500), tags: L.s(o.tags, 200), botaoTexto: L.s(o.botaoTexto, 40), botaoDestino: L.s(o.botaoDestino, 300) || "loja" }; });
    if (Array.isArray(r.numeros)) b.numeros = r.numeros.slice(0, 6).map((n) => { const o = (n ?? {}) as Record<string, unknown>; return { valor: L.s(o.valor, 20), rotulo: L.s(o.rotulo, 60) }; });
    return [b];
  });
}

// Só imagens https (ou do próprio site) e destinos conhecidos: nada de "javascript:" vindo do conteúdo editado.
export const urlImagem = (u: string) => (/^https:\/\/[^\s"'<>]+$/i.test(u) || /^\/[^\s/"'<>][^\s"'<>]*$/.test(u) ? u : "");
export function hrefDestino(destino: string, ctx: { slug: string; whatsapp: string | null }): string | null {
  if (destino === "loja") return `/online/${ctx.slug}`;
  if (destino === "whatsapp") { const d = (ctx.whatsapp ?? "").replace(/\D/g, ""); return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? "55" + d : d}` : null; }
  if (/^#[a-z0-9]{3,12}$/.test(destino)) return destino;
  if (/^https:\/\/[^\s"'<>]+$/i.test(destino)) return destino;
  if (/^(tel:\+?[0-9]{8,15}|mailto:[^\s"'<>]+@[^\s"'<>]+)$/i.test(destino)) return destino;
  return null;
}

// Site antigo (campos simples) vira seções, para nada se perder ao abrir o editor novo.
export function blocosDeLegado(s: { nome: string; descricao: string | null; whatsapp: string | null; titulo: string | null; sobre: string | null; diferenciais: string | null; endereco: string | null; horario: string | null; email: string | null; instagram: string | null }): Bloco[] {
  const h = blocoVazio("hero"); h.titulo = s.titulo ?? s.nome; h.texto = s.descricao ?? ""; h.botao1Texto = "Conheça nossa loja online"; h.botao2Texto = s.whatsapp ? "Falar no WhatsApp" : "";
  const out = [h];
  const difs = (s.diferenciais ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  if (difs.length) { const l = blocoVazio("lista"); l.titulo = "Nossos diferenciais"; l.itens = difs.slice(0, 6).map((t) => ({ ...itemVazio(), titulo: t })); out.push(l); }
  if (s.sobre) { const t = blocoVazio("texto"); t.menu = "Sobre"; t.titulo = "Sobre a empresa"; t.texto = s.sobre; out.push(t); }
  const lj = blocoVazio("loja"); lj.menu = "Loja online"; lj.titulo = "Conheça nossa loja online"; lj.texto = "Compre direto da fábrica, sem cadastro. Escolha os produtos, monte o carrinho e acompanhe seu pedido."; out.push(lj);
  const c = blocoVazio("contato"); c.menu = "Contato"; c.titulo = "Contato"; c.endereco = s.endereco ?? ""; c.horario = s.horario ?? ""; c.email = s.email ?? ""; c.instagram = s.instagram ?? ""; c.formulario = true; out.push(c);
  return out;
}

// Modelo completo (estrutura de um site industrial), com textos de exemplo para a fábrica trocar.
export function modeloCompleto(nome: string): Bloco[] {
  const it = (titulo: string, texto = "", extra: Partial<Item> = {}): Item => ({ ...itemVazio(), titulo, texto, ...extra });
  const mk = (tipo: Tipo, o: Partial<Bloco>): Bloco => ({ ...blocoVazio(tipo), ...o });
  return [
    mk("hero", { etiqueta: "Fábrica", titulo: "Qualidade de fábrica, direto para você", texto: "Produtos com controle de qualidade, entrega para todo o Brasil e atendimento direto com quem fabrica.", botao1Texto: "Conheça nossa loja online", botao1Destino: "loja", botao2Texto: "Solicitar orçamento", botao2Destino: "whatsapp", numeros: [{ valor: "30+", rotulo: "anos de experiência" }, { valor: "500+", rotulo: "clientes atendidos" }] }),
    mk("passos", { menu: "Processo", etiqueta: "Processo", titulo: "Do início ao seu pedido", itens: [it("Matéria-prima", "Selecionamos a matéria-prima com rigor."), it("Produção", "Fabricação com controle em cada etapa."), it("Entrega", "Separamos, embalamos e enviamos para você.")] }),
    mk("cartoes", { menu: "Produtos", etiqueta: "Produtos", titulo: "Nossos produtos", texto: "Conheça a linha completa.", itens: [it("Produto 1", "Descrição do produto.", { tags: "Indústria, Construção", botaoTexto: "Pedir orçamento", botaoDestino: "whatsapp" }), it("Produto 2", "Descrição do produto.", { tags: "Varejo", botaoTexto: "Ver na loja", botaoDestino: "loja" }), it("Produto 3", "Descrição do produto.", { tags: "Atacado", botaoTexto: "Pedir orçamento", botaoDestino: "whatsapp" })] }),
    mk("galeria", { menu: "Operação", etiqueta: "A operação", titulo: "Conheça a nossa estrutura", texto: "Envie fotos da fábrica, da produção e dos produtos.", itens: [it("Fábrica"), it("Produção"), it("Expedição")] }),
    mk("historia", { menu: "História", etiqueta: "Nossa história", titulo: "Anos de tradição", itens: [it("O começo", "Como a empresa nasceu."), it("Crescimento", "Como a capacidade e a qualidade evoluíram."), it("Hoje", "Onde estamos e para onde vamos.")], numeros: [{ valor: "1990", rotulo: "no mercado desde" }, { valor: "500+", rotulo: "clientes" }] }),
    mk("lista", { etiqueta: "Quem compra de nós", titulo: "Setores atendidos", itens: [it("Indústria"), it("Construção civil"), it("Comércio")] }),
    mk("loja", { menu: "Loja online", titulo: "Conheça nossa loja online", texto: "Compre direto da fábrica, sem cadastro. Escolha os produtos, monte o carrinho e acompanhe seu pedido." }),
    mk("contato", { menu: "Contato", etiqueta: "Orçamento", titulo: "Monte seu pedido, a gente responde", texto: "Informe o que precisa e envie direto para o WhatsApp.", formulario: true }),
    mk("chamada", { titulo: "Precisa de um orçamento?", texto: "Fale com a nossa equipe.", botao1Texto: "Falar no WhatsApp", botao1Destino: "whatsapp" }),
  ];
}
