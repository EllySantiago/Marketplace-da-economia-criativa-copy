# ADR-004: IA consultada só pela API, com fallback

- **Status:** Aceita
- **Data:** 2026-11-21
- **Autor:** Everton Nunes Batista
- **Projeto:** Origem · marketplace da economia criativa e do artesanato de Pernambuco

## Contexto

O módulo de IA, com recomendação, sentimento e classificação, é um serviço separado em Python. Se o navegador o chamasse direto, poderia forjar o usuário no cabeçalho, mostrar preço e estoque desatualizados e quebrar a página quando a IA estivesse fora do ar.

## Decisão

O site só fala com a API. A API repassa as chamadas para a IA com o usuário tirado do token e com limite de 2 s, conforme o RNF-02. Se a IA demorar, der erro ou responder algo inválido, a recomendação cai para os produtos mais populares e o selo de sentimento deixa de aparecer.

## Consequências

- Ganhos: o site nunca quebra por causa da IA; ninguém pede recomendação em nome de outra pessoa; todo uso dos dados fica no log da IA com quem chamou.
- Perdas: um salto de rede a mais em cada chamada.

## Alternativas consideradas

- Navegador chamando a IA direto: descartado pelos riscos acima.
- Sem fallback: descartado porque a vitrine ficaria vazia sempre que a IA caísse.

## Verificação

- `backend/testes/api/recomendacoes.test.js` e `analises.test.js` sobem uma IA falsa e cobrem os casos de IA lenta, com erro e com resposta inválida.
- CT-18 do Plano de Testes.
