// Tipos e utilidades da vitrine pública (o que o cliente final vê).
export type ProdutoVitrine = { id: number; nome: string; descricao: string | null; foto_url: string | null; preco_centavos: number; sob_encomenda: boolean; maximo: number };

export type Vitrine = {
  nome: string; descricao: string | null; whatsapp: string | null;
  frete_fixo_centavos: number; frete_gratis_acima_centavos: number | null;
  produtos: ProdutoVitrine[];
};

export type PedidoPublico = {
  loja: string; whatsapp: string | null; instrucoes_pagamento: string | null;
  numero: number; status: string; cliente_nome: string; rastreio: string | null;
  subtotal_centavos: number; frete_centavos: number; total_centavos: number;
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

export const apenasDigitos = (t: string) => t.replace(/\D/g, "");
