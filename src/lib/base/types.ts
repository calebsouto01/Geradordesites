// Tipos da base comum dos módulos (perfil da empresa, aprovações e histórico).
export const MODULOS: Record<string, string> = { conta: "Conta", social: "Social media", trafego: "Tráfego", atendente: "Atendente", secretario: "Secretário", sites: "Sites" };

export const STATUS: Record<string, string> = { pendente: "Pendente", aprovado: "Aprovado", recusado: "Recusado", expirado: "Expirado", executado: "Executado", falhou: "Falhou" };

export const ATORES: Record<string, string> = { voce: "Você", ia: "IA", sistema: "Sistema" };

export type Aprovacao = {
  id: number; modulo: string; tipo: string; titulo: string; resumo: string | null;
  status: string; nota: string | null; expira_em: string | null; decidido_em: string | null; created_at: string;
};

export type Acao = { id: number; modulo: string; ator: string; acao: string; detalhe: string | null; created_at: string };

// Pedido pendente cujo prazo passou aparece como expirado, mesmo antes de o banco registrar.
export const statusAtual = (a: Pick<Aprovacao, "status" | "expira_em">, agora = Date.now()) =>
  a.status === "pendente" && a.expira_em && new Date(a.expira_em).getTime() <= agora ? "expirado" : a.status;

export const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Aceita "@perfil", "perfil" ou o link do Instagram e devolve só o nome de usuário.
export const usuarioInstagram = (v: string) =>
  v.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];
