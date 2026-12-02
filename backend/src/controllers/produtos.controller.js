// ============================================================================
// Controller de produtos: lê a query/URL, chama o service, responde.
// ============================================================================

import * as produtosService from "../services/produtos.service.js";
import * as analisesService from "../services/analises.service.js";
import { idDaUrl, invalido, exigirCorpo, texto } from "../utils/validacao.js";

/**
 * Limites dos corpos de produto e de avaliação. Os mesmos valores estão no
 * openapi.yaml (NovoProduto e NovaAvaliacao): mudar aqui exige mudar lá.
 */
const LIMITES = Object.freeze({
  nome: { min: 3, max: 150 },
  descricaoMax: 2000,
  precoMax: 1_000_000,
  estoqueMax: 100_000,
  classificacaoMax: 100, // categoria, técnica e região: nomes vindos de GET /filtros
  imagemMax: 300,
  nota: { min: 1, max: 5 },
  comentarioMax: 1000,
});

/** Diferença tolerada ao conferir 2 casas decimais: 133.3 * 100 dá 13330.000000000002. */
const TOLERANCIA_CENTAVOS = 1e-8;

/** Valor de filtro da query string: ausente, vazio ou "Todas" = sem filtro. */
function filtro(valor, campo) {
  if (valor === undefined) return null;
  if (typeof valor !== "string") throw invalido(`Informe um único valor para ${campo}.`);
  const limpo = valor.trim();
  return limpo === "" || limpo === "Todas" ? null : limpo;
}

export async function listar(req, res) {
  const textoArtesao = filtro(req.query.artesaoId, "artesaoId");
  let artesaoId = null;
  if (textoArtesao !== null) {
    artesaoId = Number(textoArtesao);
    if (!Number.isSafeInteger(artesaoId) || artesaoId < 1) throw invalido("artesaoId precisa ser um número inteiro.");
  }
  const filtros = {
    busca: filtro(req.query.busca, "busca"),
    regiao: filtro(req.query.regiao, "regiao"),
    tecnica: filtro(req.query.tecnica, "tecnica"),
    categoria: filtro(req.query.categoria, "categoria"),
    artesaoId,
  };
  const { produtos, doCache } = await produtosService.listar(filtros, req.usuario);
  // Mostra na aba Network do navegador se a resposta veio da memória (HIT) ou do banco (MISS).
  res.set("X-Cache", doCache ? "HIT" : "MISS");
  res.json(produtos);
}

export async function buscarPorId(req, res) {
  res.json(await produtosService.buscarPorId(idDaUrl(req.params.id, "Produto"), req.usuario));
}

export async function listarAvaliacoes(req, res) {
  res.json(await produtosService.listarAvaliacoes(idDaUrl(req.params.id, "Produto"), req.usuario));
}

export async function sentimento(req, res) {
  res.json(await analisesService.sentimentoDoProduto(idDaUrl(req.params.id, "Produto"), req.usuario));
}

/** Corpo { nota: 1 a 5, comentario?: texto até 1000 caracteres }. */
function novaAvaliacao(corpo) {
  exigirCorpo(corpo);
  const { min, max } = LIMITES.nota;
  if (!Number.isInteger(corpo.nota) || corpo.nota < min || corpo.nota > max) {
    throw invalido(`A nota precisa ser um número inteiro de ${min} a ${max}.`);
  }
  if (corpo.comentario !== undefined && typeof corpo.comentario !== "string") {
    throw invalido("O comentário precisa ser um texto.");
  }
  const comentario = (corpo.comentario ?? "").trim();
  if (comentario.length > LIMITES.comentarioMax) {
    throw invalido(`O comentário aceita no máximo ${LIMITES.comentarioMax} caracteres.`);
  }
  return { nota: corpo.nota, comentario };
}

export async function criarAvaliacao(req, res) {
  const id = idDaUrl(req.params.id, "Produto");
  res.status(201).json(await produtosService.criarAvaliacao(id, novaAvaliacao(req.body), req.usuario));
}

/**
 * Corpo de NovoProduto (frontend/src/types/produto.ts):
 * { nome, descricao, preco, estoque, categoria, tecnica, regiao, imagem, artesaoId? }
 * O artesaoId, se vier, é ignorado: o dono é quem está logado.
 */
function novoProduto(corpo) {
  exigirCorpo(corpo);
  const preco = corpo.preco;
  if (typeof preco !== "number" || !Number.isFinite(preco) || preco <= 0 || preco > LIMITES.precoMax) {
    throw invalido("O preço precisa ser um número maior que zero.");
  }
  const centavos = preco * 100;
  if (Math.abs(centavos - Math.round(centavos)) > TOLERANCIA_CENTAVOS) {
    throw invalido("O preço aceita no máximo 2 casas decimais.");
  }
  if (!Number.isInteger(corpo.estoque) || corpo.estoque < 0 || corpo.estoque > LIMITES.estoqueMax) {
    throw invalido("O estoque precisa ser um número inteiro, zero ou maior.");
  }
  const imagem = texto(corpo.imagem, "imagem", { max: LIMITES.imagemMax });
  if (!/^https?:\/\/\S+$/i.test(imagem)) throw invalido("A imagem precisa ser um endereço http(s).");
  return {
    nome: texto(corpo.nome, "nome", LIMITES.nome),
    descricao: typeof corpo.descricao === "string" ? corpo.descricao.trim().slice(0, LIMITES.descricaoMax) : "",
    preco,
    estoque: corpo.estoque,
    categoria: texto(corpo.categoria, "categoria", { max: LIMITES.classificacaoMax }),
    tecnica: texto(corpo.tecnica, "tecnica", { max: LIMITES.classificacaoMax }),
    regiao: texto(corpo.regiao, "regiao", { max: LIMITES.classificacaoMax }),
    imagem,
  };
}

export async function criar(req, res) {
  res.status(201).json(await produtosService.criar(novoProduto(req.body), req.usuario));
}

export async function atualizar(req, res) {
  const id = idDaUrl(req.params.id, "Produto");
  res.json(await produtosService.atualizar(id, novoProduto(req.body), req.usuario));
}

export async function desativar(req, res) {
  await produtosService.desativar(idDaUrl(req.params.id, "Produto"), req.usuario);
  res.status(204).end();
}

