"""Domínio do Origem: estoque, histórico com desfazer, fila de pedidos e saída prioritária."""

import pathlib
import unittest

from estruturas import ChaveNaoEncontradaError, Estoque, EstoqueInsuficienteError, FilaDePedidos, Pedido, Produto, SaidaPrioritaria
from estruturas.origem import PADRAO, carregar, demonstrar


def catalogo():
    return Estoque([
        Produto(1, "Cangaceiro de Barro", 285.0, 3),
        Produto(2, "Oratório em Cedro", 620.0, 1),
        Produto(3, "Bolsa de Crochê", 145.0, 5),
        Produto(4, "Peixe em Madeira", 120.0, 0),
    ])


class TestEstoque(unittest.TestCase):
    def test_consultas(self):
        e = catalogo()
        self.assertEqual(len(e), 4)
        self.assertEqual(e.obter(3).nome, "Bolsa de Crochê")
        self.assertIs(e.buscar_por_id_binaria(2), e.obter(2))
        self.assertEqual([p.id for p in e.faixa_de_preco(100, 300)], [4, 3, 1])
        self.assertEqual([p.id for p in e.ordenados(chave=lambda p: p.preco, decrescente=True)], [2, 1, 3, 4])
        with self.assertRaises(ChaveNaoEncontradaError):
            e.obter(99)
        with self.assertRaises(ChaveNaoEncontradaError):
            e.buscar_por_id_binaria(99)

    def test_nao_aceita_id_repetido_nem_valores_negativos(self):
        e = catalogo()
        with self.assertRaises(ValueError):
            e.adicionar(Produto(1, "outro", 10.0, 1))
        with self.assertRaises(ValueError):
            Produto(9, "x", -1.0, 1)

    def test_baixar_sem_estoque_e_recusado(self):
        e = catalogo()
        with self.assertRaises(EstoqueInsuficienteError):
            e.baixar(4, 1)
        with self.assertRaises(ValueError):
            e.baixar(1, 0)
        self.assertFalse(e.pode_desfazer())

    def test_desfazer_volta_cada_operacao_na_ordem_inversa(self):
        e = catalogo()
        e.baixar(1, 2)
        e.repor(3, 4)
        e.alterar_preco(2, 700.0)
        e.remover(4)
        e.adicionar(Produto(5, "Carranca", 330.0, 2))
        self.assertEqual(e.desfazer(), "adicionar")
        self.assertNotIn(5, e)
        self.assertEqual(e.desfazer(), "remover")
        self.assertIn(4, e)
        self.assertEqual(e.desfazer(), "preco")
        self.assertEqual(e.obter(2).preco, 620.0)
        self.assertEqual([p.id for p in e.faixa_de_preco(600, 650)], [2])  # a árvore também voltou
        self.assertEqual(e.desfazer(), "repor")
        self.assertEqual(e.obter(3).estoque, 5)
        self.assertEqual(e.desfazer(), "baixar")
        self.assertEqual(e.obter(1).estoque, 3)
        self.assertFalse(e.pode_desfazer())


class TestPedidos(unittest.TestCase):
    def test_fila_atende_por_ordem_de_chegada_e_baixa_o_estoque(self):
        e, fila = catalogo(), FilaDePedidos()
        fila.enfileirar(Pedido("A").adicionar_item(1, 1))
        fila.enfileirar(Pedido("B").adicionar_item(3, 2))
        self.assertEqual(fila.processar_proximo(e).codigo, "A")
        self.assertEqual(fila.processar_proximo(e).codigo, "B")
        self.assertEqual((e.obter(1).estoque, e.obter(3).estoque), (2, 3))

    def test_pedido_sem_estoque_e_tudo_ou_nada(self):
        e, fila = catalogo(), FilaDePedidos()
        fila.enfileirar(Pedido("C").adicionar_item(1, 1).adicionar_item(3, 1).adicionar_item(2, 5))
        with self.assertRaises(EstoqueInsuficienteError):
            fila.processar_proximo(e)
        self.assertEqual((e.obter(1).estoque, e.obter(3).estoque, e.obter(2).estoque), (3, 5, 1))
        self.assertEqual(len(fila), 0)

    def test_saida_prioritaria_com_empates_na_ordem_de_chegada(self):
        saida = SaidaPrioritaria()
        for codigo, prioridade in (("a", 1), ("b", 3), ("c", 1), ("d", 2), ("e", 3)):
            saida.entrar(Pedido(codigo, prioridade))
        self.assertEqual([saida.proximo().codigo for _ in range(5)], ["b", "e", "d", "a", "c"])


@unittest.skipUnless(pathlib.Path(PADRAO).exists(), "catálogo do Origem não encontrado")
class TestCatalogoReal(unittest.TestCase):
    def test_carrega_o_catalogo_e_a_demonstracao_nao_altera_o_estoque(self):
        e = carregar(PADRAO)
        self.assertGreater(len(e), 5)
        antes = [(p.id, p.estoque, p.preco) for p in e]
        linhas = []
        demonstrar(e, saida=linhas.append)
        self.assertEqual([(p.id, p.estoque, p.preco) for p in e], antes)
        self.assertFalse(e.pode_desfazer())
        self.assertTrue(any("Árvore binária" in l for l in linhas))


if __name__ == "__main__":
    unittest.main()
