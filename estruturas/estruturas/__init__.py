"""Estruturas de dados próprias do Origem (PI 3 · AED).

Nenhuma delas usa as coleções prontas do Python (list, dict, set, deque...)
para guardar os dados: as encadeadas usam nós, e as que precisam de acesso por
índice usam o ``Vetor`` de tamanho fixo. O teste ``test_sem_colecoes_prontas``
confere isso lendo o código-fonte.
"""

from .arvore_busca import ArvoreBuscaBinaria
from .busca import busca_binaria, busca_sequencial
from .dominio import Estoque, EstoqueInsuficienteError, FilaDePedidos, Pedido, Produto, SaidaPrioritaria
from .erros import ChaveNaoEncontradaError, EstruturaCheiaError, EstruturaVaziaError
from .fila import Fila
from .fila_circular import FilaCircular
from .hash import TabelaHash
from .lista import ListaEncadeada
from .ordenacao import insertion_sort, merge_sort, quick_sort, selection_sort
from .pilha import Pilha
from .vetor import Vetor

__all__ = (
    "Estoque",
    "EstoqueInsuficienteError",
    "FilaDePedidos",
    "Pedido",
    "Produto",
    "SaidaPrioritaria",
    "busca_binaria",
    "busca_sequencial",
    "insertion_sort",
    "merge_sort",
    "quick_sort",
    "selection_sort",
    "ArvoreBuscaBinaria",
    "ChaveNaoEncontradaError",
    "EstruturaCheiaError",
    "EstruturaVaziaError",
    "Fila",
    "FilaCircular",
    "ListaEncadeada",
    "Pilha",
    "TabelaHash",
    "Vetor",
)
