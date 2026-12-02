"""Aplica as estruturas aos dados reais do Origem.

Lê o catálogo do Origem, de um arquivo exportado pela IA (``catalogo.json``) ou
da API publicada (``GET /api/produtos``), monta o ``Estoque`` e mostra cada
estrutura em uso. Não grava nada em lugar nenhum.

    uv run python -m estruturas.origem                     # ../ia-recomendacao/dados/catalogo.json
    uv run python -m estruturas.origem caminho/catalogo.json
    uv run python -m estruturas.origem http://localhost:3000/api/produtos
"""

import json
import pathlib
import sys
import urllib.request

from .busca import busca_binaria, busca_sequencial
from .dominio import Estoque, FilaDePedidos, Pedido, Produto, SaidaPrioritaria
from .lista import ListaEncadeada
from .ordenacao import quick_sort
from .vetor import Vetor

PADRAO = pathlib.Path(__file__).resolve().parents[2] / "ia-recomendacao" / "dados" / "catalogo.json"


def carregar(fonte) -> Estoque:
    """Monta o Estoque a partir do JSON. Os dados chegam como objetos do json e viram estruturas próprias."""
    if str(fonte).startswith("http"):
        with urllib.request.urlopen(str(fonte), timeout=10) as resposta:
            dados = json.load(resposta)
    else:
        dados = json.loads(pathlib.Path(fonte).read_text(encoding="utf-8"))
    itens = dados["produtos"] if "produtos" in dados else dados
    estoque = Estoque()
    for item in itens:
        if item.get("status", "ativo") == "ativo":
            estoque.adicionar(Produto.do_catalogo(item))
    estoque.esquecer_historico()  # a carga inicial não entra no histórico de desfazer
    return estoque


def _preco(produto):
    return produto.preco


def demonstrar(estoque: Estoque, saida=print) -> None:
    saida(f"Estoque: {len(estoque)} produtos ativos na ListaEncadeada, indexados na TabelaHash e na árvore por preço.")

    primeiro = next(iter(estoque))
    saida(f"\nTabelaHash · obter({primeiro.id}) → {estoque.obter(primeiro.id)}")
    saida(f"Busca binária por id → {estoque.buscar_por_id_binaria(primeiro.id)}")

    saida("\nÁrvore binária de busca · produtos entre R$ 100 e R$ 200:")
    for produto in estoque.faixa_de_preco(100, 200):
        saida(f"  R$ {produto.preco:8.2f}  {produto.nome}")

    saida("\nMerge sort · os 3 mais caros:")
    caros = estoque.ordenados(chave=_preco, decrescente=True)
    i = 0
    while i < 3 and i < len(caros):
        saida(f"  R$ {caros[i].preco:8.2f}  {caros[i].nome}")
        i += 1

    nomes = Vetor.de(p.nome for p in estoque)
    quick_sort(nomes)
    alvo = nomes[len(nomes) // 2]
    pos_seq, comp_seq = busca_sequencial(Vetor.de(p.nome for p in estoque), alvo)
    pos_bin, comp_bin = busca_binaria(nomes, alvo)
    saida(f"\nBusca por nome {alvo!r}: sequencial em {comp_seq} comparações, binária em {comp_bin} (vetor ordenado por quick sort).")

    saida("\nPilha · baixar 1 unidade e desfazer:")
    antes = primeiro.estoque
    if antes > 0:
        estoque.baixar(primeiro.id, 1)
        saida(f"  baixar → estoque {primeiro.estoque}")
        saida(f"  desfazer({estoque.desfazer()}) → estoque {primeiro.estoque}, igual ao de antes ({antes})")

    saida("\nFila de pedidos e saída prioritária:")
    com_estoque = ListaEncadeada(p for p in estoque if p.estoque > 0)
    fila, saida_prioritaria = FilaDePedidos(), SaidaPrioritaria()
    prioridade = 0
    for produto in com_estoque:
        if prioridade == 3:
            break
        fila.enfileirar(Pedido(f"PE-DEMO-{produto.id}", prioridade=prioridade).adicionar_item(produto.id, 1))
        prioridade += 1
    while len(fila):
        pedido = fila.processar_proximo(estoque)
        saida_prioritaria.entrar(pedido)
        saida(f"  processado na ordem de chegada: {pedido}")
    while len(saida_prioritaria):
        saida(f"  enviado por prioridade: {saida_prioritaria.proximo()}")
    while estoque.pode_desfazer():  # devolve o estoque dos pedidos de demonstração
        estoque.desfazer()


if __name__ == "__main__":
    demonstrar(carregar(sys.argv[1] if len(sys.argv) > 1 else PADRAO))
