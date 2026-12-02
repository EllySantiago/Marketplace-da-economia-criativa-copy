# ADR-002: Prisma nas consultas comuns e SQL puro nos pontos críticos

- **Status:** Aceita
- **Data:** 2026-11-14
- **Autor:** Everton Nunes Batista
- **Projeto:** Origem · marketplace da economia criativa e do artesanato de Pernambuco

## Contexto

A disciplina de Desenvolvimento Web pede um backend em camadas com ORM, e a referência é o Prisma. O schema do banco já existia em SQL, feito pela equipe de Banco de Dados, em `backend/sql/`. Três pontos do sistema dependem de recursos do PostgreSQL que o Prisma não expressa com garantia: a baixa de estoque condicional do checkout, a fila com `FOR UPDATE SKIP LOCKED` e a busca sem acento.

## Decisão

Gerar o `schema.prisma` a partir do banco existente com `prisma db pull` e usar o Prisma nas consultas comuns. Manter SQL puro no `UPDATE` condicional do checkout, na fila e na busca sem acento. O SQL de `backend/sql/` continua sendo a fonte do schema, e o projeto não usa `prisma migrate`.

## Consequências

- Ganhos: atende à stack da disciplina; as consultas comuns ficam mais curtas e tipadas; as garantias de concorrência do FCCPD continuam intactas; a equipe de BD segue dona do schema.
- Perdas: há dois estilos de acesso ao banco. Para não espalhar, os dois ficam restritos à camada de repositório.

## Alternativas consideradas

- Só Prisma: descartado porque não garante a baixa condicional atômica nem o `SKIP LOCKED`.
- Só SQL: descartado porque não atende à stack pedida pela disciplina de Web.
- `prisma migrate` como fonte do schema: descartado porque apagaria o trabalho da equipe de BD e pode recriar o banco.

## Verificação

- A suíte `npm test` do backend roda contra um PostgreSQL real e cobre as rotas que usam os dois estilos.
- A bateria do FCCPD U1, `npm run evidencias`, foi reexecutada depois da migração para o Prisma, com o mesmo resultado: 10 aprovadas, 40 recusadas e estoque 0.
