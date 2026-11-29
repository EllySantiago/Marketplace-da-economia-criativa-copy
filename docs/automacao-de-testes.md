# Automação dos testes do Plano de Testes (v2.10)

Workflow: `.github/workflows/testes.yml`. Roda em todo pull request, em todo push na `main` e sob demanda
(aba **Actions → Testes → Run workflow**). Não precisa de segredo nenhum.

## 1. O que cada job roda

| Job | O que roda |
|---|---|
| `api` (Node 22 e 24) | `node --test testes/api/*.test.js` com PostgreSQL próprio. Inclui o novo `plano-ct31-ct32.test.js`. O log sai como artefato, no formato de `evidencias-u2/testes-api-AAAA-MM-DD.txt` |
| `ia` | os quatro testes Python da IA |
| `fccpd` | concorrência, deadlock e fila (CT-01, 03, 27, 28) |
| `e2e` | sobe API + IA + site; roda `casos.sh`, **`casos-de-tela.mjs`** (novo) e o `roteiro-navegador.mjs` |
| `e2e-publicado` | só manual, com `site_url`: o roteiro antigo contra o site publicado. **Não** rode o `casos-de-tela.mjs` lá: ele grava dados |

## 2. Onde cada CT está automatizado

| CT | Onde | Observação |
|---|---|---|
| CT-01, 27, 28 | job `fccpd` | |
| CT-21 a 26, 29, 30, 34 | job `api` | já estavam |
| CT-31, CT-32 | `backend/testes/api/plano-ct31-ct32.test.js` | **novos**; fecham a parte "parcial" do log de 23/11 |
| CT-33 | `casos-de-tela.mjs` (job `e2e`) | **novo**; precisa da IA real, por isso não está no `npm test` |
| CT-02 a CT-20 (parte de tela) | `evidencias-u2/casos-de-tela.mjs` | **novo**, ver seção 3 |
| CT-35 | manual | depende do ambiente publicado |

Cada verificação aparece como uma linha `OK` ou `FALHA` com o número do CT, e cada caso gera um print `CT-XX.png`
no artefato `e2e-prints-e-logs`. Isso serve de evidência para a seção 8.4.

## 3. O que cada caso de tela confere

- **CT-02** compra pela tela: PE-XXXX, estoque baixou, carrinho vazio, pedido em "Meus pedidos".
- **CT-03** outro comprador leva a última unidade antes: o checkout mostra "Estoque insuficiente", o botão fica desabilitado e nenhum pedido é criado.
- **CT-04** cadastro, sair e login com a conta nova. **CT-05** login recusado com a mesma mensagem para e-mail existente e inexistente.
- **CT-06** artesão pendente cria produto; visitante não o vê (vitrine, busca, lista de artesãos, URL direta); depois da aprovação do admin, aparece.
- **CT-07 e CT-20** comprador e artesão barrados em `/admin`; comprador e visitante barrados em `/painel-artesao`.
- **CT-08** todos os produtos ativos na vitrine e o estado vazio. O produto inativo fora da vitrine é conferido no CT-15.
- **CT-09** busca com e sem resultado. **CT-10** produto esgotado (id 8 do seed): indisponível, mas listado.
- **CT-11 e CT-12** carrinho: totais, remoção, persistência e limite de estoque.
- **CT-13** frete em R$ 399,90, 400,00, 400,10 e 3 × 133,30, igual no carrinho e no checkout (os produtos de preço exato são criados pela API e removidos no fim).
- **CT-14 e CT-19** status do pedido: o painel só oferece as transições válidas, o comprador vê cada mudança, a inválida (enviado → pendente) é recusada com 400, e outro artesão recebe 403.
- **CT-15** produto criado no painel vai para a vitrine, estoque 0 vira "Esgotado", remover tira da vitrine.
- **CT-16** nome em branco, preço e estoque negativos (o navegador recusa) e preço zero (a API recusa).
- **CT-17** filtros isolados, combinados e removidos.
- **CT-18** `/api/recomendacoes/**` derrubado (503 e conexão cortada): a página do produto continua inteira.

## 4. Divergência do plano encontrada

O CT-17 do plano pede filtro por **técnica** × região, mas o catálogo da tela **não tem filtro de técnica** (só busca,
região, categoria, preço máximo e "somente em estoque"; técnica existe só na API). O teste usa região × categoria.
Vale ajustar o texto do CT-17 ou registrar que a técnica não está na interface.

## 5. Como colocar no projeto (caminhos a partir da raiz do repositório)

Descompacte `origem-ci-testes.zip` **na raiz** (a pasta que tem `backend/`, `frontend/`, `ia-recomendacao/`).
Ele cria estes arquivos, todos novos:

```
.github/workflows/testes.yml
.github/actions/preparar-backend/action.yml
backend/testes/api/plano-ct31-ct32.test.js
evidencias-u2/casos-de-tela.mjs
docs/automacao-de-testes.md
```

Fluxo sugerido (convenção do `docs/plano-u2.md`: `feat/u2-<etapa>-<nome>`):

```bash
git checkout main && git pull
git checkout -b feat/u2-testes-automacao
# descompacte o zip na raiz e confira:
git status
git add .github backend/testes/api/plano-ct31-ct32.test.js evidencias-u2/casos-de-tela.mjs docs/automacao-de-testes.md
git commit -m "test: workflow de CI e casos de tela do plano (CT-02 a CT-20, CT-31 a CT-33)"
git push -u origin feat/u2-testes-automacao
```

Abra o pull request: o próprio PR dispara o workflow (aba **Checks** / **Actions**). Os resultados de cada caso
ficam no resumo de cada job e nos artefatos.

Para testar só a suíte da API no seu computador (com o banco do docker compose no ar):

```bash
cd backend && node --test testes/api/plano-ct31-ct32.test.js
```

## 6. Limites e cuidados

- **Nada disto foi executado por quem escreveu**, porque faltava PostgreSQL e rede. Os seletores foram tirados do
  código do frontend, mas é esperado que alguma linha `FALHA` na primeira execução seja ajuste de seletor ou de
  tempo, não defeito do sistema. A linha traz a mensagem do erro e o print do caso mostra a tela.
- Antes de aceitar um `OK`, faça a **sabotagem**: quebre de propósito a regra testada e confira que o teste falha
  (por exemplo, tire a invalidação do cache na atualização de produto para o CT-32, ou o `disabled` do botão do
  checkout para o CT-03).
- Os casos de tela **gravam dados** (compras, cadastros, produtos). Só rodam no banco descartável do CI ou num banco
  local de teste. Com `ESCREVE_DADOS=0` eles pulam o que grava.
- `teste-concorrencia.js`, `teste-deadlock.js` e o roteiro antigo só terminam com erro se explodirem; o workflow
  confere o veredito no texto. O ideal é corrigir os scripts (`process.exitCode = 1` no ramo de falha).
- Marque `api`, `ia`, `fccpd` e `e2e` como verificações obrigatórias em *Settings → Branches* para a regra "teste
  verde antes do PR" não depender de memória.
