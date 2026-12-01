// ============================================================================
// Regressão do D-12: a API recusava preços válidos de 2 casas decimais
// (133,30; 19,99; 1,10...) porque comparava `Math.round(p * 100) !== p * 100`
// em ponto flutuante (133.3 * 100 = 13330.000000000002).
// Também confere que o que DEVE ser recusado continua sendo (3 casas, zero, negativo).
// ============================================================================

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app } from "../../src/app.js";
import { pool } from "../../src/config/database.js";

const DOMINIO_TESTE = "@d12preco.teste.origem.invalid";
const rodada = Date.now();
const t = {};
const auth = (req, token) => req.set("Authorization", `Bearer ${token}`);

const corpo = (preco, nome) => ({
  nome: nome ?? `Preco${rodada} ${preco}`,
  descricao: "Peça criada pelo teste de preço (D-12).",
  preco,
  estoque: 1,
  categoria: "cerâmica",
  tecnica: "Barro Cozido",
  regiao: "SERTÃO",
  imagem: "https://exemplo.org/d12.jpg",
});

before(async () => {
  const email = `artesao${rodada}${DOMINIO_TESTE}`;
  const r = await request(app)
    .post("/auth/registrar")
    .send({ nome: "Artesã Preço", email, senha: "segredo1", perfil: "artesao", regiao: "Sertão" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await pool.query("UPDATE artesao SET aprovado = TRUE WHERE usuario_id = $1", [r.body.usuario.id]);
  t.token = r.body.token;
});

after(async () => {
  const usuarios = `SELECT id FROM usuario WHERE email LIKE '%${DOMINIO_TESTE}'`;
  await pool.query(`DELETE FROM produto WHERE artesao_id IN (${usuarios})`);
  await pool.query(`DELETE FROM usuario WHERE email LIKE '%${DOMINIO_TESTE}'`);
  await pool.end();
});

describe("D-12 · preço com 2 casas decimais", () => {
  test("preços válidos que o ponto flutuante estraga são aceitos (POST)", async () => {
    for (const preco of [133.3, 19.99, 1.1, 0.29, 399.9, 400, 400.1, 24.9]) {
      const r = await auth(request(app).post("/produtos"), t.token).send(corpo(preco));
      assert.equal(r.status, 201, `R$ ${preco} devia ser aceito: ${JSON.stringify(r.body)}`);
      assert.equal(r.body.preco, preco);
    }
  });

  test("o PUT também aceita (usa a mesma validação)", async () => {
    const criado = await auth(request(app).post("/produtos"), t.token).send(corpo(50, `PrecoPut${rodada}`));
    assert.equal(criado.status, 201);
    const r = await auth(request(app).put(`/produtos/${criado.body.id}`), t.token).send(corpo(133.3, `PrecoPut${rodada}`));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.preco, 133.3);
  });

  test("o que não é preço de centavos continua recusado: 3 casas, zero e negativo", async () => {
    for (const preco of [10.555, 0.001, 133.301, 0, -5]) {
      const r = await auth(request(app).post("/produtos"), t.token).send(corpo(preco, `Recusa${rodada}${preco}`));
      assert.equal(r.status, 400, `R$ ${preco} devia ser recusado, veio ${r.status}`);
    }
  });
});
