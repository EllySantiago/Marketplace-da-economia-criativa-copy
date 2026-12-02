# ADR-005: Hospedagem gratuita em Vercel, Render e Neon, com worker embutido

- **Status:** Aceita
- **Data:** 2026-11-22
- **Autor:** Everton Nunes Batista
- **Projeto:** Origem · marketplace da economia criativa e do artesanato de Pernambuco

## Contexto

A equipe não tem orçamento. O plano gratuito do Render não oferece processo worker, e o Postgres gratuito dele expira em 30 dias.

## Decisão

Site na Vercel; API e IA no Render, na região de Ohio, perto do banco no Neon, que fica em AWS US East 2. Em produção o worker da fila roda dentro do processo da API, com `WORKER_EMBUTIDO=true`. Tudo que depende do provedor fica em variáveis de ambiente, e só o `render.yaml` é específico do Render.

## Consequências

- Ganhos: custo zero; trocar de provedor não exige mudar código.
- Perdas: o serviço gratuito do Render dorme depois de 15 minutos sem uso, e o primeiro acesso leva cerca de 1 minuto; o worker divide a máquina com a API.

## Alternativas consideradas

- Postgres do Render: descartado porque expira em 30 dias, antes do fim do semestre.
- Worker como serviço separado: descartado porque não existe no plano gratuito.

## Verificação

- `docs/deploy.md` descreve o passo a passo e as variáveis.
- CT-35 do Plano de Testes, executado no ambiente publicado.
