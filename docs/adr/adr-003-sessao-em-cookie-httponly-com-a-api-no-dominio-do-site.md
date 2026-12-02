# ADR-003: Sessão em cookie httpOnly com a API no domínio do site

- **Status:** Aceita
- **Data:** 2026-11-14
- **Autor:** Everton Nunes Batista
- **Projeto:** Origem · marketplace da economia criativa e do artesanato de Pernambuco

## Contexto

Guardar o JWT no `localStorage` o deixa acessível a qualquer script injetado na página. O site e a API ficam em provedores diferentes, então um cookie entre domínios exigiria CORS com credenciais e `SameSite=None`.

## Decisão

Gravar o JWT no cookie `origem_sessao`, com `HttpOnly`, `SameSite=Lax` e `Secure` em produção. O Next reescreve `/api/*` para a API, de modo que o navegador só enxerga o domínio do site. O cabeçalho `Authorization: Bearer` continua aceito, com prioridade, para testes e scripts. O perfil do usuário é relido do banco a cada requisição, e não confiado ao token.

## Consequências

- Ganhos: nenhum token fica acessível por JavaScript; não há CORS no navegador; trocar o perfil de alguém no banco vale na hora.
- Perdas: uma consulta ao banco por requisição autenticada; o site depende do rewrite para falar com a API.

## Alternativas consideradas

- JWT no `localStorage`: descartado pela exposição a scripts injetados.
- Cookie entre domínios: descartado por exigir `SameSite=None` e CORS com credenciais.

## Verificação

- `backend/testes/api/sessao.test.js`: cookie com os atributos certos, Bearer com prioridade, saída que apaga o cookie e CORS com credenciais.
- CT-30 do Plano de Testes.
