// Tipos e utilidades da vitrine pública (o que o cliente final vê).
export type ProdutoVitrine = { id: number; nome: string; descricao: string | null; foto_url: string | null; preco_centavos: number; sob_encomenda: boolean; maximo: number };

export type Vitrine = {
  nome: string; descricao: string | null; whatsapp: string | null;
  frete_fixo_centavos: number; frete_gratis_acima_centavos: number | null; pagamento_online?: boolean; site_ativo?: boolean;
  produtos: ProdutoVitrine[];
};

export type PedidoPublico = {
  loja: string; whatsapp: string | null; instrucoes_pagamento: string | null; pagamento_online?: boolean;
  numero: number; status: string; cliente_nome: string; rastreio: string | null;
  subtotal_centavos: number; frete_centavos: number; desconto_centavos: number; total_centavos: number; etapas: { status: string; em: string }[];
  endereco: string | null; cidade: string | null; uf: string | null; created_at: string;
  itens: { nome: string; quantidade: number; preco_centavos: number }[];
};

// Mesma regra do banco, só para mostrar o frete antes de fechar o pedido (o valor valendo é o do servidor).
export const freteDe = (v: Pick<Vitrine, "frete_fixo_centavos" | "frete_gratis_acima_centavos">, subtotal: number) =>
  v.frete_gratis_acima_centavos !== null && subtotal >= v.frete_gratis_acima_centavos ? 0 : v.frete_fixo_centavos;

export const STATUS_CLIENTE: Record<string, string> = {
  recebido: "Pedido recebido, aguardando pagamento", pago: "Pagamento confirmado", preparacao: "Em preparação",
  enviado: "Enviado", entregue: "Entregue", cancelado: "Cancelado",
};

export const ETAPAS_CLIENTE = ["recebido", "pago", "preparacao", "enviado", "entregue"];

export const apenasDigitos = (t: string) => t.replace(/\D/g, "");

// Pedidos feitos neste aparelho (para o cliente achar de novo sem digitar nada).
export type PedidoSalvo = { token: string; numero: number; em: string };
const chaveMem = (slug: string) => `lv-pedidos-${slug}`;
export function lerPedidosSalvos(slug: string): PedidoSalvo[] {
  try { const l = JSON.parse(localStorage.getItem(chaveMem(slug)) ?? "[]"); return Array.isArray(l) ? l.filter((p) => p && typeof p.token === "string" && Number.isInteger(p.numero)) : []; } catch { return []; }
}
export function salvarPedido(slug: string, p: { token: string; numero: number }) {
  try {
    const l = lerPedidosSalvos(slug).filter((x) => x.token !== p.token);
    l.unshift({ token: p.token, numero: p.numero, em: new Date().toISOString() });
    localStorage.setItem(chaveMem(slug), JSON.stringify(l.slice(0, 20)));
  } catch { /* sem memória local */ }
}

export type SiteEmpresa = {
  nome: string; descricao: string | null; whatsapp: string | null; loja_ativa: boolean;
  titulo: string | null; sobre: string | null; diferenciais: string | null; endereco: string | null; horario: string | null; email: string | null; instagram: string | null;
  blocos: unknown; cor: string | null;
  destaques: { id: number; nome: string; foto_url: string | null; preco_centavos: number; sob_encomenda: boolean }[];
};
