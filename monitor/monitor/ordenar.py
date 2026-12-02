"""Ordenações do painel, com os algoritmos próprios de ``estruturas`` (PI 3 · AED).

- Containers: merge sort, porque é estável. Containers com o mesmo uso de
  memória continuam na ordem alfabética em que o coletor já os entrega.
- Eventos por gravidade: quick sort pela chave (peso da severidade, instante),
  do mais grave e mais novo para o mais leve e mais antigo. A chave é única na
  prática, então a falta de estabilidade não muda o resultado.
"""

from estruturas import ListaEncadeada, Vetor, merge_sort, quick_sort

CRITERIOS_CONTAINERS = ("nome", "memoria_percentual", "memoria_uso", "cpu", "reinicios")
PESO_SEVERIDADE = (("critico", 3), ("atencao", 2), ("info", 1))


def _para_lista(vetor) -> ListaEncadeada:
    return ListaEncadeada(vetor)


def containers_ordenados(containers, por: str) -> ListaEncadeada:
    """Nome em ordem alfabética; os números do maior para o menor."""
    if por not in CRITERIOS_CONTAINERS:
        raise ValueError(f"critério inválido: {por}; use um de {', '.join(CRITERIOS_CONTAINERS)}")
    if len(containers) == 0:
        return ListaEncadeada()
    vetor = Vetor.de(containers)
    merge_sort(vetor, chave=lambda c: c[por], decrescente=por != "nome")
    return _para_lista(vetor)


def _peso(severidade: str) -> int:
    for nome, peso in PESO_SEVERIDADE:
        if nome == severidade:
            return peso
    return 0


def eventos_por_gravidade(eventos) -> ListaEncadeada:
    if len(eventos) == 0:
        return ListaEncadeada()
    vetor = Vetor.de(eventos)
    quick_sort(vetor, chave=lambda e: (_peso(e["severidade"]), e["instante"]), decrescente=True)
    return _para_lista(vetor)
