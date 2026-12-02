"""O domínio do Origem montado com as estruturas próprias (rubrica de AED).

| entidade                    | estrutura              | por quê                                        |
|-----------------------------|------------------------|------------------------------------------------|
| estoque do catálogo         | ListaEncadeada         | percorrer todos os produtos, inserir e remover  |
| produto pelo id             | TabelaHash             | consulta em O(1) médio                          |
| produtos por faixa de preço | ArvoreBuscaBinaria     | intervalo em O(h + k), sem varrer o catálogo    |
| histórico de operações      | Pilha                  | "desfazer" volta a última operação primeiro     |
| pedidos aguardando          | Fila                   | ordem de chegada                                |
| saída de estoque por        | ListaEncadeada com     | o mais urgente fica sempre na frente            |
| prioridade                  | inserção ordenada      |                                                 |

Os produtos vêm do catálogo real do Origem (ver ``estruturas/origem.py``).
"""

from .arvore_busca import ArvoreBuscaBinaria
from .busca import busca_binaria
from .erros import ChaveNaoEncontradaError
from .fila import Fila
from .hash import TabelaHash
from .lista import ListaEncadeada
from .ordenacao import merge_sort
from .pilha import Pilha
from .vetor import Vetor


class EstoqueInsuficienteError(ValueError):
    pass


class Produto:
    __slots__ = ("id", "nome", "preco", "estoque", "categoria", "regiao")

    def __init__(self, id, nome, preco, estoque, categoria="", regiao=""):
        if preco < 0 or estoque < 0:
            raise ValueError("preço e estoque não podem ser negativos")
        self.id = id
        self.nome = nome
        self.preco = preco
        self.estoque = estoque
        self.categoria = categoria
        self.regiao = regiao

    @classmethod
    def do_catalogo(cls, item) -> "Produto":
        """Converte um produto do catálogo da API (``GET /produtos`` ou ``catalogo.json``)."""
        return cls(item["id"], item["nome"], float(item["preco"]), int(item["estoque"]),
                   item.get("categoria", ""), item.get("regiao", ""))

    def __repr__(self) -> str:
        return f"Produto({self.id}, {self.nome!r}, R$ {self.preco:.2f}, estoque {self.estoque})"


class Estoque:
    """Catálogo com índice por id, índice por preço e histórico com desfazer.

    | operação                    | custo                          |
    |-----------------------------|--------------------------------|
    | obter(id)                   | O(1) médio (hash)              |
    | adicionar                   | O(1) lista + O(1) hash + O(h)  |
    | remover                     | O(n) lista + O(1) hash + O(h)  |
    | baixar / repor              | O(1) médio                     |
    | faixa_de_preco              | O(h + k)                       |
    | desfazer                    | O(1) pilha + custo da operação |
    | ordenados                   | O(n log n) (merge sort)        |
    | buscar_por_id_binaria       | O(n log n) para ordenar + O(log n) |
    """

    def __init__(self, produtos=None):
        self._produtos = ListaEncadeada()
        self._por_id = TabelaHash()
        self._por_preco = ArvoreBuscaBinaria()
        self._historico = Pilha()
        if produtos is not None:
            for produto in produtos:
                self._incluir(produto)

    # ------------------------------------------------------------- consulta
    def __len__(self) -> int:
        return len(self._produtos)

    def __iter__(self):
        return iter(self._produtos)

    def __contains__(self, id) -> bool:
        return id in self._por_id

    def obter(self, id) -> Produto:
        return self._por_id[id]

    def faixa_de_preco(self, minimo, maximo) -> ListaEncadeada:
        return self._por_preco.intervalo(minimo, maximo)

    def ordenados(self, chave, decrescente: bool = False, algoritmo=merge_sort) -> Vetor:
        vetor = Vetor.de(self._produtos)
        algoritmo(vetor, chave=chave, decrescente=decrescente)
        return vetor

    def buscar_por_id_binaria(self, id):
        """Mesmo resultado de ``obter``, mas por busca binária num vetor ordenado por id."""
        vetor = self.ordenados(chave=_id)
        posicao, _ = busca_binaria(vetor, id, chave=_id)
        if posicao < 0:
            raise ChaveNaoEncontradaError(id)
        return vetor[posicao]

    # ------------------------------------------------------------- operações
    def adicionar(self, produto: Produto) -> None:
        self._incluir(produto)
        self._historico.empilhar(("adicionar", produto, None))

    def remover(self, id) -> Produto:
        produto = self._excluir(id)
        self._historico.empilhar(("remover", produto, None))
        return produto

    def baixar(self, id, quantidade: int) -> None:
        produto = self.obter(id)
        if quantidade <= 0:
            raise ValueError("a quantidade deve ser positiva")
        if produto.estoque < quantidade:
            raise EstoqueInsuficienteError(f"{produto.nome}: pedido {quantidade}, disponível {produto.estoque}")
        produto.estoque -= quantidade
        self._historico.empilhar(("baixar", produto, quantidade))

    def repor(self, id, quantidade: int) -> None:
        if quantidade <= 0:
            raise ValueError("a quantidade deve ser positiva")
        produto = self.obter(id)
        produto.estoque += quantidade
        self._historico.empilhar(("repor", produto, quantidade))

    def alterar_preco(self, id, novo_preco: float) -> None:
        if novo_preco < 0:
            raise ValueError("o preço não pode ser negativo")
        produto = self.obter(id)
        antigo = produto.preco
        self._mudar_preco(produto, novo_preco)
        self._historico.empilhar(("preco", produto, antigo))

    def esquecer_historico(self) -> None:
        """Esvazia a pilha de desfazer (usado depois da carga inicial do catálogo)."""
        self._historico = Pilha()

    def pode_desfazer(self) -> bool:
        return not self._historico.vazia()

    def desfazer(self) -> str:
        """Desfaz a última operação. Devolve o nome dela."""
        operacao, produto, dado = self._historico.desempilhar()
        if operacao == "adicionar":
            self._excluir(produto.id)
        elif operacao == "remover":
            self._incluir(produto)
        elif operacao == "baixar":
            produto.estoque += dado
        elif operacao == "repor":
            produto.estoque -= dado
        elif operacao == "preco":
            self._mudar_preco(produto, dado)
        return operacao

    # ------------------------------------------------------------- internos
    def _incluir(self, produto: Produto) -> None:
        if produto.id in self._por_id:
            raise ValueError(f"produto {produto.id} já está no estoque")
        self._produtos.inserir_fim(produto)
        self._por_id.colocar(produto.id, produto)
        self._por_preco.inserir(produto.preco, produto)

    def _excluir(self, id) -> Produto:
        produto = self._por_id.remover(id)
        self._produtos.remover(produto)
        self._por_preco.remover(produto.preco, produto)
        return produto

    def _mudar_preco(self, produto: Produto, preco: float) -> None:
        self._por_preco.remover(produto.preco, produto)
        produto.preco = preco
        self._por_preco.inserir(preco, produto)


def _id(produto):
    return produto.id


class Pedido:
    __slots__ = ("codigo", "itens", "prioridade")

    def __init__(self, codigo, prioridade: int = 0):
        self.codigo = codigo
        self.itens = ListaEncadeada()  # pares (id do produto, quantidade)
        self.prioridade = prioridade

    def adicionar_item(self, produto_id, quantidade: int) -> "Pedido":
        self.itens.inserir_fim((produto_id, quantidade))
        return self

    def __repr__(self) -> str:
        return f"Pedido({self.codigo!r}, prioridade {self.prioridade}, {len(self.itens)} item(ns))"


class FilaDePedidos:
    """Pedidos atendidos por ordem de chegada, como a fila do worker da API."""

    def __init__(self):
        self._fila = Fila()

    def __len__(self) -> int:
        return len(self._fila)

    def enfileirar(self, pedido: Pedido) -> None:
        self._fila.enfileirar(pedido)

    def processar_proximo(self, estoque: Estoque) -> Pedido:
        """Tira o próximo pedido e baixa o estoque, tudo ou nada.

        Se faltar estoque para algum item, as baixas já feitas são desfeitas pela
        pilha do estoque e o erro sobe; o pedido não volta para a fila.
        """
        pedido = self._fila.desenfileirar()
        feitas = 0
        try:
            for produto_id, quantidade in pedido.itens:
                estoque.baixar(produto_id, quantidade)
                feitas += 1
        except (EstoqueInsuficienteError, ChaveNaoEncontradaError):
            while feitas > 0:
                estoque.desfazer()
                feitas -= 1
            raise
        return pedido


class SaidaPrioritaria:
    """Pedidos separados para envio, sempre do mais prioritário para o menos.

    Inserção ordenada na lista: O(n) para entrar, O(1) para sair. Empates saem
    na ordem de chegada, porque a inserção é estável.
    """

    def __init__(self):
        self._lista = ListaEncadeada()

    def __len__(self) -> int:
        return len(self._lista)

    def __iter__(self):
        return iter(self._lista)

    def entrar(self, pedido: Pedido) -> None:
        self._lista.inserir_ordenado(pedido, chave=_prioridade, decrescente=True)

    def proximo(self) -> Pedido:
        return self._lista.remover_inicio()


def _prioridade(pedido):
    return pedido.prioridade
