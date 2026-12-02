"""Cálculos do benchmark de rede: percentil, jitter e perda."""

import unittest

from estruturas import ListaEncadeada, Vetor
from monitor.benchmark_rede import percentil, resumir


class TestBenchmarkRede(unittest.TestCase):
    def test_percentil_pelo_posto_mais_proximo(self):
        v = Vetor.de(range(1, 101))  # 1..100
        self.assertEqual((percentil(v, 50), percentil(v, 95), percentil(v, 99), percentil(v, 100)), (50, 95, 99, 100))
        self.assertEqual(percentil(Vetor.de([7]), 95), 7)

    def test_resumo_com_jitter_perda_e_bytes(self):
        medidas = ListaEncadeada([(True, 10.0, 100), (True, 12.0, 100), (False, 2000.0, 0), (True, 11.0, 100), (True, 15.0, 100)])
        r = resumir(medidas)
        self.assertEqual((r["total"], r["falhas"], r["perda_pct"], r["bytes"]), (5, 1, 20.0, 400))
        self.assertEqual((r["minimo"], r["maximo"], r["mediana"]), (10.0, 15.0, 11.0))
        self.assertEqual(r["jitter"], 3.0)  # |12-10| = 2 e |15-11| = 4; a falha corta a sequência

    def test_tudo_falhando_nao_tem_latencia(self):
        r = resumir(ListaEncadeada([(False, 2000.0, 0)] * 3))
        self.assertEqual(r["perda_pct"], 100.0)
        self.assertNotIn("mediana", r)


if __name__ == "__main__":
    unittest.main()
