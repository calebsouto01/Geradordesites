// Tipos e utilidades do módulo Loja (produtos, estoque, pedidos e equipe).

export const PAPEIS: Record<string, string> = { admin: "Administrador", vendas: "Vendas", expedicao: "Expedição", financeiro: "Financeiro" };

export const CANAIS: Record<string, string> = {
  loja: "Loja própria", nuvemshop: "Nuvemshop", mercadopago: "Mercado Pago", marketplace: "Marketplace", encomenda: "Sob encomenda", manual: "Pedido manual",
};

export const STATUS_PEDIDO: Record<string, string> = {
  recebido: "Recebido", pago: "Pago", preparacao: "Em preparação", enviado: "Enviado", entregue: "Entregue", cancelado: "Cancelado",
};

// Ordem do caminho de um pedido. Cancelar é possível antes do envio.
export const ETAPAS = ["recebido", "pago", "preparacao", "enviado", "entregue"] as const;

export type Papel = "admin" | "vendas" | "expedicao" | "financeiro";

export type Produto = {
  id: number; sku: string | null; nome: string; descricao: string | null; foto_url: string | null; preco_centavos: number; preco_cnpj_centavos: number | null; peso_g: number | null;
  estoque: number; estoque_minimo: number; sob_encomenda: boolean; ativo: boolean;
};

export type Pedido = {
  id: number; numero: number; canal: string; canal_ref: string | null; status: string; tipo_cliente: string;
  cliente_nome: string; cliente_documento: string | null; cliente_email: string | null; cliente_telefone: string | null;
  cep: string | null; endereco: string | null; cidade: string | null; uf: string | null;
  subtotal_centavos: number; frete_centavos: number; desconto_centavos: number; total_centavos: number;
  rastreio: string | null; observacao: string | null; created_at: string;
};

export type PedidoItem = { id: number; pedido_id: number; nome: string; quantidade: number; preco_centavos: number };
export type PedidoEvento = { id: number; pedido_id: number; status: string; nota: string | null; created_at: string };

export type Resumo = {
  por_canal: { canal: string; pedidos: number; total_centavos: number }[];
  por_status: Record<string, number>;
  vendas_hoje_centavos: number; vendas_semana_centavos: number; vendas_mes_centavos: number;
  estoque_baixo: { id: number; nome: string; estoque: number; minimo: number }[];
};

// Quem pode fazer o quê (o banco também confere; aqui só decide o que mostrar).
export const pode = {
  produtos: (p: Papel | null) => p === "admin" || p === "vendas",
  excluirProduto: (p: Papel | null) => p === "admin",
  estoque: (p: Papel | null) => p === "admin" || p === "vendas" || p === "expedicao",
  criarPedido: (p: Papel | null) => p === "admin" || p === "vendas",
  equipe: (p: Papel | null) => p === "admin",
};

// Próxima etapa e quem pode avançar o pedido até ela.
export function proximaEtapa(status: string, papel: Papel | null): string | null {
  const i = ETAPAS.indexOf(status as (typeof ETAPAS)[number]);
  if (i < 0 || i >= ETAPAS.length - 1 || !papel) return null;
  const prox = ETAPAS[i + 1];
  const quem: Record<string, Papel[]> = { pago: ["admin", "vendas", "financeiro"], preparacao: ["admin", "vendas", "expedicao"], enviado: ["admin", "expedicao"], entregue: ["admin", "expedicao"] };
  return quem[prox].includes(papel) ? prox : null;
}
export const podeCancelar = (status: string, papel: Papel | null) => (papel === "admin" || papel === "vendas") && !["enviado", "entregue", "cancelado"].includes(status);

export const brl = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Aceita "1.234,56", "1234,56" ou "1234.56" e devolve centavos; null se inválido.
export function paraCentavos(v: string): number | null {
  const t = v.trim().replace(/\s|R\$/g, "");
  if (!t) return null;
  const n = /,/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) && n >= 0 && n < 100_000_000 ? Math.round(n * 100) : null;
}
export const deCentavos = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));

export const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Traduz os avisos do banco em frases para a pessoa.
export function mensagemErro(msg: string | undefined): string {
  const m = msg ?? "";
  if (m.includes("estoque_insuficiente")) return `Estoque insuficiente${m.includes(":") ? ` para ${m.split(":").slice(1).join(":").trim()}` : ""}.`;
  if (m.includes("sem_permissao")) return "Sua função não permite esta ação.";
  if (m.includes("transicao_invalida")) return "Esta mudança de etapa não é permitida.";
  if (m.includes("pedido_encerrado")) return "Este pedido já foi encerrado.";
  if (m.includes("usuario_nao_encontrado")) return "Não há conta com este e-mail. A pessoa precisa criar a conta primeiro.";
  if (m.includes("ja_e_membro")) return "Esta pessoa já faz parte de uma equipe.";
  if (m.includes("usuario_invalido")) return "Você já é o administrador desta loja.";
  if (m.includes("produto_indisponivel")) return "Algum produto está inativo ou não existe mais.";
  if (m.includes("cliente_sem_nome")) return "Informe o nome do cliente.";
  if (m.includes("quantidade_invalida")) return "Confira as quantidades.";
  if (m.includes("duplicate key") && m.includes("canal")) return "Já existe um pedido deste canal com o mesmo código.";
  if (m.includes("duplicate key") && m.includes("sku")) return "Já existe um produto com este código (SKU).";
  return "Não foi possível concluir. Tente de novo.";
}

// Peso: o cadastro guarda gramas; a tela usa quilos (ex.: 1,5).
export function paraGramas(v: string): number | null {
  const t = v.trim().replace(/\s|kg/gi, "");
  if (!t) return null;
  const n = /,/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100_000 ? Math.round(n * 1000) : null;
}
export const deGramas = (g: number | null) => (g === null ? "" : String(g / 1000).replace(".", ","));
export const pesoTexto = (g: number | null) => (g === null ? "—" : g >= 1000 ? `${String(g / 1000).replace(".", ",")} kg` : `${g} g`);
