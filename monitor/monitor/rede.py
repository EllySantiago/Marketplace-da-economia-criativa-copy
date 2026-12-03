"""Métricas de rede do painel (tela 4): interfaces da máquina e qualidade de cada serviço.

Interfaces: ``/proc/1/net/dev`` do host. O ``/proc/net`` aponta para a rede do
processo que lê, que dentro do container seria a rede do próprio coletor; o do
PID 1 é a rede da máquina, onde aparecem a interface física, as pontes do
Docker e um par veth por container. Entre duas leituras calcula-se:

- vazão: bytes e pacotes por segundo, recebidos e enviados;
- erros e descartes: pacotes perdidos pela interface no período.

Serviços: a thread de serviços já faz um GET por checagem. Aqui ficam as
últimas ``JANELA`` checagens de cada serviço, numa FilaCircular, e delas saem:

- latência média;
- jitter: média da diferença, em módulo, entre latências consecutivas, a mesma
  ideia da RFC 3550 sem a suavização exponencial;
- perda: porcentagem de checagens sem resposta 2xx na janela.
"""

import os
import time

from estruturas import FilaCircular, ListaEncadeada, TabelaHash

from . import proc as _proc

JANELA = int(os.environ.get("JANELA_REDE", 20))
CAMPOS = ("rx_bytes", "rx_pacotes", "rx_erros", "rx_descartes", "tx_bytes", "tx_pacotes", "tx_erros", "tx_descartes")
# Posições das colunas de /proc/net/dev: recebidos 0-7, enviados 8-15.
COLUNAS = (0, 1, 2, 3, 8, 9, 10, 11)


def ler_interfaces(proc: str | None = None) -> TabelaHash:
    """interface → TabelaHash com os contadores acumulados desde que a máquina ligou."""
    caminho = f"{proc or _proc.PROC}/1/net/dev"
    resultado = TabelaHash()
    with open(caminho, encoding="utf-8") as arquivo:
        for numero, linha in enumerate(arquivo):
            if numero < 2 or ":" not in linha:  # as duas primeiras linhas são o cabeçalho
                continue
            nome, _, resto = linha.partition(":")
            valores = resto.split()
            contadores = TabelaHash()
            for campo, coluna in zip(CAMPOS, COLUNAS):
                contadores.colocar(campo, int(valores[coluna]))
            resultado.colocar(nome.strip(), contadores)
    return resultado


def _tipo(nome: str) -> str:
    if nome == "lo":
        return "loopback"
    if nome.startswith("veth"):
        return "container"
    if nome.startswith(("docker", "br-", "podman", "cni")):
        return "ponte"
    return "física"


def taxas(anterior: TabelaHash, atual: TabelaHash, segundos: float) -> ListaEncadeada:
    """Diferença entre duas leituras, por interface, em ordem de tráfego (maior primeiro).

    Interface que sumiu entre as leituras (container parado) é ignorada; a que
    apareceu entra na próxima volta, quando houver uma leitura anterior dela.
    """
    resultado = ListaEncadeada()
    if segundos <= 0:
        return resultado
    for nome, agora in atual.itens():
        antes = anterior.obter(nome, None)
        if antes is None:
            continue
        i = TabelaHash()
        i.colocar("interface", nome)
        i.colocar("tipo", _tipo(nome))
        for sentido in ("rx", "tx"):
            # max(0, ...): o contador volta a zero se a interface for recriada.
            i.colocar(f"{sentido}_bytes_s", round(max(0, agora[f"{sentido}_bytes"] - antes[f"{sentido}_bytes"]) / segundos, 1))
            i.colocar(f"{sentido}_pacotes_s", round(max(0, agora[f"{sentido}_pacotes"] - antes[f"{sentido}_pacotes"]) / segundos, 1))
        pacotes = max(0, agora["rx_pacotes"] - antes["rx_pacotes"]) + max(0, agora["tx_pacotes"] - antes["tx_pacotes"])
        problemas = 0
        for campo in ("rx_erros", "rx_descartes", "tx_erros", "tx_descartes"):
            problemas += max(0, agora[campo] - antes[campo])
        i.colocar("erros_e_descartes", problemas)
        i.colocar("perda_pct", round(100 * problemas / (pacotes + problemas), 2) if pacotes + problemas else 0.0)
        i.colocar("total_bytes_s", i["rx_bytes_s"] + i["tx_bytes_s"])
        resultado.inserir_ordenado(i, chave=_trafego, decrescente=True)
    return resultado


def _trafego(interface):
    return interface["total_bytes_s"]


class MedidorDeRede:
    """Guarda a leitura anterior para calcular as taxas na seguinte."""

    def __init__(self, proc: str | None = None):
        self._proc = proc
        self._anterior = ler_interfaces(proc)
        self._instante = time.monotonic()

    def medir(self) -> TabelaHash:
        atual = ler_interfaces(self._proc)
        agora = time.monotonic()
        interfaces = taxas(self._anterior, atual, agora - self._instante)
        self._anterior, self._instante = atual, agora
        resumo = TabelaHash()
        rx = tx = 0.0
        problemas = 0
        for i in interfaces:
            if i["tipo"] == "física":  # o tráfego que entra e sai da máquina
                rx += i["rx_bytes_s"]
                tx += i["tx_bytes_s"]
            problemas += i["erros_e_descartes"]
        resumo.colocar("rx_bytes_s", round(rx, 1))
        resumo.colocar("tx_bytes_s", round(tx, 1))
        resumo.colocar("erros_e_descartes", problemas)
        resumo.colocar("interfaces", interfaces)
        return resumo


class QualidadePorServico:
    """Janela das últimas checagens de cada serviço. Usada só pela thread consumidora."""

    def __init__(self, janela: int = JANELA):
        self._janela = janela
        self._checagens = TabelaHash()  # serviço → FilaCircular de (ok, latência em ms)

    def registrar(self, servico: TabelaHash) -> None:
        """Acrescenta a checagem e completa o serviço com latência média, jitter e perda."""
        fila = self._checagens.obter(servico["nome"], None)
        if fila is None:
            fila = FilaCircular(self._janela)
            self._checagens.colocar(servico["nome"], fila)
        fila.colocar_descartando((servico["ok"], servico["latencia_ms"]))
        servico.colocar("janela", len(fila))
        servico.colocar("latencia_media_ms", None)
        servico.colocar("jitter_ms", None)
        falhas = soma = n = diferencas = pares = 0
        anterior = None
        for ok, latencia in fila.instantaneo():
            if not ok:
                falhas += 1
                anterior = None  # o jitter só compara respostas seguidas
                continue
            soma += latencia
            n += 1
            if anterior is not None:
                diferencas += abs(latencia - anterior)
                pares += 1
            anterior = latencia
        servico.colocar("perda_pct", round(100 * falhas / len(fila), 1))
        if n:
            servico.colocar("latencia_media_ms", round(soma / n, 1))
        if pares:
            servico.colocar("jitter_ms", round(diferencas / pares, 1))
