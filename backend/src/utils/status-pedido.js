/**
 * Status de pedido: os nomes são os do tipo status_pedido do DDL
 * (backend/sql/01_schema.sql), e as regras que dependem deles ficam aqui,
 * num lugar só.
 */

export const STATUS = Object.freeze({
  PENDENTE: "pendente",
  CONFIRMADO: "confirmado",
  EM_PRODUCAO: "em_producao",
  ENVIADO: "enviado",
  ENTREGUE: "entregue",
  CANCELADO: "cancelado",
});

/** Transições permitidas (iguais a obterProximosStatus do frontend). */
export const PROXIMOS_STATUS = Object.freeze({
  [STATUS.PENDENTE]: [STATUS.CONFIRMADO, STATUS.CANCELADO],
  [STATUS.CONFIRMADO]: [STATUS.EM_PRODUCAO, STATUS.CANCELADO],
  [STATUS.EM_PRODUCAO]: [STATUS.ENVIADO, STATUS.CANCELADO],
  [STATUS.ENVIADO]: [STATUS.ENTREGUE],
  [STATUS.ENTREGUE]: [],
  [STATUS.CANCELADO]: [],
});

/** Filtro do Prisma para "pedido que conta como venda": tudo menos cancelado. */
export const CONTA_COMO_VENDA = Object.freeze({ not: STATUS.CANCELADO });

/** Filtro do Prisma para "pedido que o artesão ainda não começou a produzir". */
export const AGUARDANDO_PRODUCAO = Object.freeze({ in: [STATUS.PENDENTE, STATUS.CONFIRMADO] });
