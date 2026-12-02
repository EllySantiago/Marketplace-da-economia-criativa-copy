"""Ordenação e busca: resultado igual ao do Python, estabilidade e casos de borda."""

import random
import unittest

from estruturas import Vetor, busca_binaria, busca_sequencial, insertion_sort, merge_sort, quick_sort, selection_sort
from estruturas.ordenacao import ALGORITMOS

ESTAVEIS = ("insertion", "merge")


def como_lista(vetor):
    return [v for v in vetor]


class TestOrdenacao(unittest.TestCase):
    def conferir(self, valores, **kw):
        esperado = sorted(valores, key=kw.get("chave"), reverse=kw.get("decrescente", False))
        for nome, algoritmo in ALGORITMOS:
            with self.subTest(algoritmo=nome, n=len(valores)):
                vetor = Vetor.de(valores)
                algoritmo(vetor, **kw)
                if kw.get("chave") is None:
                    self.assertEqual(como_lista(vetor), esperado)
                else:
                    chave = kw["chave"]
                    self.assertEqual([chave(v) for v in vetor], [chave(v) for v in esperado])

    def test_aleatorios_de_varios_tamanhos(self):
        gerador = random.Random(42)
        for n in (1, 2, 3, 15, 16, 17, 100, 1000):
            self.conferir([gerador.randint(-50, 50) for _ in range(n)])

    def test_ja_ordenado_invertido_e_todos_iguais(self):
        n = 500
        self.conferir(list(range(n)))
        self.conferir(list(range(n, 0, -1)))
        self.conferir([7] * n)

    def test_decrescente_e_com_chave(self):
        gerador = random.Random(7)
        precos = [round(gerador.uniform(10, 700), 2) for _ in range(300)]
        self.conferir(precos, decrescente=True)
        registros = [(gerador.randint(1, 20), i) for i in range(300)]
        self.conferir(registros, chave=lambda r: r[0])

    def test_estaveis_mantem_a_ordem_dos_empates(self):
        registros = [(i % 5, i) for i in range(200)]
        for nome, algoritmo in ALGORITMOS:
            if nome not in ESTAVEIS:
                continue
            with self.subTest(algoritmo=nome):
                vetor = Vetor.de(registros)
                algoritmo(vetor, chave=lambda r: r[0])
                self.assertEqual(como_lista(vetor), sorted(registros, key=lambda r: r[0]))

    def test_quick_sort_com_100_mil_ordenados_nao_estoura_a_recursao(self):
        vetor = Vetor.de(range(100_000))
        quick_sort(vetor)
        self.assertEqual(vetor[0], 0)
        self.assertEqual(vetor[99_999], 99_999)

    def test_comparacoes_seguem_a_teoria(self):
        n = 200
        self.assertEqual(selection_sort(Vetor.de(range(n))), n * (n - 1) // 2)  # sempre n(n-1)/2
        self.assertEqual(insertion_sort(Vetor.de(range(n))), n - 1)  # melhor caso: já ordenado
        self.assertEqual(insertion_sort(Vetor.de(range(n, 0, -1))), n * (n - 1) // 2)  # pior caso
        self.assertLessEqual(merge_sort(Vetor.de(range(n, 0, -1))), n * 8)  # n log2 n ≈ 1529


class TestBusca(unittest.TestCase):
    def setUp(self):
        self.vetor = Vetor.de(range(0, 2000, 2))  # 0, 2, 4, ..., 1998

    def test_sequencial_acha_e_nao_acha(self):
        self.assertEqual(busca_sequencial(self.vetor, 0), (0, 1))
        self.assertEqual(busca_sequencial(self.vetor, 1998), (999, 1000))
        self.assertEqual(busca_sequencial(self.vetor, 3), (-1, 1000))

    def test_binaria_acha_e_nao_acha_em_log_n(self):
        for alvo in (0, 2, 1000, 1998):
            with self.subTest(alvo=alvo):
                posicao, comparacoes = busca_binaria(self.vetor, alvo)
                self.assertEqual(self.vetor[posicao], alvo)
                self.assertLessEqual(comparacoes, 11)  # ceil(log2 1000) + 1
        self.assertEqual(busca_binaria(self.vetor, 3)[0], -1)
        self.assertEqual(busca_binaria(self.vetor, -1)[0], -1)
        self.assertEqual(busca_binaria(self.vetor, 5000)[0], -1)

    def test_binaria_devolve_a_primeira_ocorrencia(self):
        vetor = Vetor.de([1, 2, 2, 2, 3])
        self.assertEqual(busca_binaria(vetor, 2)[0], 1)

    def test_vetor_de_um_gerador(self):
        self.assertEqual(como_lista(Vetor.de(x * x for x in range(4))), [0, 1, 4, 9])
        with self.assertRaises(ValueError):
            Vetor.de([])


if __name__ == "__main__":
    unittest.main()
