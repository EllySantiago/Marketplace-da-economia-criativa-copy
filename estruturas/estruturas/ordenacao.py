"""Algoritmos de ordenação sobre o ``Vetor`` próprio, todos no lugar.

Cada função recebe o vetor, a ``chave`` que dá o valor comparado (como o
``key`` do Python) e ``decrescente``. Devolve o número de comparações feitas,
que o benchmark usa para comparar com a complexidade teórica.

| algoritmo  | melhor     | médio      | pior       | memória extra | estável |
|------------|------------|------------|------------|---------------|---------|
| insertion  | O(n)       | O(n²)      | O(n²)      | O(1)          | sim     |
| selection  | O(n²)      | O(n²)      | O(n²)      | O(1)          | não     |
| merge      | O(n log n) | O(n log n) | O(n log n) | O(n)          | sim     |
| quick      | O(n log n) | O(n log n) | O(n²)      | O(log n)      | não     |

No Origem: merge sort ordena as recomendações e os containers do painel
(precisa ser estável e previsível), quick sort ordena os eventos do monitor, e
insertion sort serve para listas pequenas e quase ordenadas.
"""

from .vetor import Vetor


def _identidade(valor):
    return valor


def _antes(a, b, decrescente: bool) -> bool:
    """True se ``a`` deve vir estritamente antes de ``b``."""
    return a > b if decrescente else a < b


def insertion_sort(vetor: Vetor, chave=_identidade, decrescente: bool = False) -> int:
    """Insere cada elemento na posição certa da parte já ordenada, à esquerda."""
    comparacoes = 0
    i = 1
    while i < len(vetor):
        atual = vetor[i]
        k = chave(atual)
        j = i - 1
        while j >= 0:
            comparacoes += 1
            if not _antes(k, chave(vetor[j]), decrescente):
                break
            vetor[j + 1] = vetor[j]
            j -= 1
        vetor[j + 1] = atual
        i += 1
    return comparacoes


def selection_sort(vetor: Vetor, chave=_identidade, decrescente: bool = False) -> int:
    """Procura o menor do resto e troca com a posição atual. Sempre n(n-1)/2 comparações."""
    comparacoes = 0
    n = len(vetor)
    i = 0
    while i < n - 1:
        escolhido = i
        k_escolhido = chave(vetor[i])
        j = i + 1
        while j < n:
            comparacoes += 1
            k = chave(vetor[j])
            if _antes(k, k_escolhido, decrescente):
                escolhido, k_escolhido = j, k
            j += 1
        if escolhido != i:
            vetor[i], vetor[escolhido] = vetor[escolhido], vetor[i]
        i += 1
    return comparacoes


def merge_sort(vetor: Vetor, chave=_identidade, decrescente: bool = False) -> int:
    """De baixo para cima: junta blocos de 1, 2, 4... usando um vetor auxiliar.

    A versão iterativa não depende do limite de recursão do Python. Em caso de
    empate o elemento da esquerda vem primeiro, então é estável.
    """
    n = len(vetor)
    if n < 2:
        return 0
    comparacoes = 0
    origem, destino = vetor, Vetor(n)
    largura = 1
    while largura < n:
        inicio = 0
        while inicio < n:
            meio = min(inicio + largura, n)
            fim = min(inicio + 2 * largura, n)
            i, j, k = inicio, meio, inicio
            while i < meio and j < fim:
                comparacoes += 1
                if _antes(chave(origem[j]), chave(origem[i]), decrescente):
                    destino[k] = origem[j]
                    j += 1
                else:
                    destino[k] = origem[i]
                    i += 1
                k += 1
            while i < meio:
                destino[k] = origem[i]
                i += 1
                k += 1
            while j < fim:
                destino[k] = origem[j]
                j += 1
                k += 1
            inicio += 2 * largura
        origem, destino = destino, origem
        largura *= 2
    if origem is not vetor:  # o resultado terminou no auxiliar: copia de volta
        i = 0
        while i < n:
            vetor[i] = origem[i]
            i += 1
    return comparacoes


def quick_sort(vetor: Vetor, chave=_identidade, decrescente: bool = False) -> int:
    """Partição de Hoare com pivô pela mediana de três.

    A mediana de três evita o pior caso O(n²) com entrada já ordenada. A
    recursão só desce na parte menor e a maior continua no laço, então a
    profundidade fica em O(log n) mesmo com 100 mil elementos.
    """
    contador = _Contador()
    _quick(vetor, 0, len(vetor) - 1, chave, decrescente, contador)
    return contador.valor


class _Contador:
    __slots__ = ("valor",)

    def __init__(self):
        self.valor = 0


def _quick(vetor, inicio, fim, chave, decrescente, contador) -> None:
    while inicio < fim:
        if fim - inicio < 16:  # trechos pequenos: insertion sort é mais rápido
            _insertion_trecho(vetor, inicio, fim, chave, decrescente, contador)
            return
        meio = (inicio + fim) // 2
        a, b, c = chave(vetor[inicio]), chave(vetor[meio]), chave(vetor[fim])
        contador.valor += 3
        # Ordena os três valores entre si; o do meio é o pivô.
        if _antes(b, a, decrescente):
            a, b = b, a
        if _antes(c, b, decrescente):
            b, c = c, b
            if _antes(b, a, decrescente):
                a, b = b, a
        pivo = b
        i, j = inicio - 1, fim + 1
        while True:
            i += 1
            contador.valor += 1
            while _antes(chave(vetor[i]), pivo, decrescente):
                i += 1
                contador.valor += 1
            j -= 1
            contador.valor += 1
            while _antes(pivo, chave(vetor[j]), decrescente):
                j -= 1
                contador.valor += 1
            if i >= j:
                break
            vetor[i], vetor[j] = vetor[j], vetor[i]
        if j - inicio < fim - j:
            _quick(vetor, inicio, j, chave, decrescente, contador)
            inicio = j + 1
        else:
            _quick(vetor, j + 1, fim, chave, decrescente, contador)
            fim = j


def _insertion_trecho(vetor, inicio, fim, chave, decrescente, contador) -> None:
    i = inicio + 1
    while i <= fim:
        atual = vetor[i]
        k = chave(atual)
        j = i - 1
        while j >= inicio:
            contador.valor += 1
            if not _antes(k, chave(vetor[j]), decrescente):
                break
            vetor[j + 1] = vetor[j]
            j -= 1
        vetor[j + 1] = atual
        i += 1


ALGORITMOS = (
    ("insertion", insertion_sort),
    ("selection", selection_sort),
    ("merge", merge_sort),
    ("quick", quick_sort),
)
