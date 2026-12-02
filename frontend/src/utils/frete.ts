/**
 * Regra do frete. O backend calcula o mesmo valor em
 * backend/src/repositories/pedido.repository.js (calcularFrete), com as mesmas
 * duas constantes: se mudar aqui, mude lá, senão o total do checkout e o do
 * pedido gravado deixam de bater.
 */
export const SUBTOTAL_PARA_FRETE_GRATIS = 400;
export const VALOR_FRETE = 35.9;

/** Carrinho vazio não paga frete; a partir de SUBTOTAL_PARA_FRETE_GRATIS, também não. */
export function calcularFrete(subtotal: number): number {
  return subtotal === 0 || subtotal >= SUBTOTAL_PARA_FRETE_GRATIS ? 0 : VALOR_FRETE;
}
