"""Busca sequencial e busca binária sobre o ``Vetor`` próprio.

| busca      | pré-requisito     | melhor | pior     |
|------------|-------------------|--------|----------|
| sequencial | nenhum            | O(1)   | O(n)     |
| binária    | vetor ordenado    | O(1)   | O(log n) |

As duas devolvem o par (posição, comparações); posição -1 quando não acha.
"""

from .vetor import Vetor


def _identidade(valor):
    return valor


def busca_sequencial(vetor: Vetor, alvo, chave=_identidade):
    """Olha posição por posição, da primeira à última."""
    comparacoes = 0
    i = 0
    while i < len(vetor):
        comparacoes += 1
        if chave(vetor[i]) == alvo:
            return i, comparacoes
        i += 1
    return -1, comparacoes


def busca_binaria(vetor: Vetor, alvo, chave=_identidade):
    """Corta o intervalo ao meio a cada passo. O vetor precisa estar em ordem crescente de ``chave``.

    Se houver chaves repetidas, devolve a primeira ocorrência.
    """
    comparacoes = 0
    inicio, fim = 0, len(vetor) - 1
    achado = -1
    while inicio <= fim:
        meio = (inicio + fim) // 2
        k = chave(vetor[meio])
        comparacoes += 1
        if k == alvo:
            achado = meio
            fim = meio - 1  # continua à esquerda atrás da primeira ocorrência
        elif k < alvo:
            inicio = meio + 1
        else:
            fim = meio - 1
    return achado, comparacoes
