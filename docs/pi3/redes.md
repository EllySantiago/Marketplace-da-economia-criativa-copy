# Redes · PI 3 (Infraestrutura de Software)

Este documento cobre a rubrica de SO da planilha do PI: topologia e arquitetura de comunicação, requisitos de rede a partir do negócio, protocolos e APIs, benchmark de latência, vazão, perda e jitter, painel de monitoramento de rede e plano de implantação.

| Critério da rubrica | Peso | Onde |
|---|---|---|
| Topologia e arquitetura de comunicação | 20% | [seção 1](#1-topologia) |
| Requisitos de rede a partir do negócio | 17% | [seção 2](#2-requisitos-de-rede) |
| Protocolos e APIs definidos | 13% | [seção 3](#3-protocolos-e-apis) |
| Benchmark de latência, vazão, perda e jitter | 20% | [seção 4](#4-benchmark) e [`benchmark-rede-resultado.md`](benchmark-rede-resultado.md) |
| Painel de monitoramento com métricas reais de rede | 17% | [seção 5](#5-painel-de-rede), tela 4 do painel |
| Plano de implantação e migração | 13% | [seção 6](#6-plano-de-implantação-e-migração) |

## 1. Topologia

O Origem roda em dois ambientes com a mesma arquitetura lógica: o `compose.yaml`, usado no desenvolvimento, na CI e na demonstração, e a produção em serviços gerenciados.

### Produção

```mermaid
flowchart LR
    C((comprador<br/>artesão<br/>admin)) -- "HTTPS 443" --> V["Vercel<br/>site Next.js"]
    V -- "HTTPS · rewrite /api/*" --> A["Render · Ohio<br/>API Node/Express<br/>+ worker embutido"]
    A -- "HTTPS · REST/JSON<br/>limite de 2 s" --> IA["Render · Ohio<br/>módulo de IA"]
    A -- "PostgreSQL sobre TLS<br/>TCP 5432" --> DB[("Neon · AWS us-east-2 Ohio<br/>PostgreSQL 16")]
    IA -- "PostgreSQL sobre TLS" --> DB
```

O navegador só conhece o domínio do site. O Next repassa `/api/*` para a API, então o cookie de sessão é do próprio site e não há CORS no navegador (ADR-003). API, IA e banco ficam na mesma região, Ohio: a IA faz várias consultas ao banco por recomendação, e numa medição de 22/11, com a IA em Recife e o banco em Ohio, a ida e volta de 177 ms fazia cada consulta levar perto de 1 s e estourar o limite de 2 s (ADR-004, `docs/deploy.md`).

### Compose: desenvolvimento, CI e demonstração

```mermaid
flowchart TB
    subgraph host["máquina · interface física"]
      subgraph ponte["rede origem_default · ponte br-*"]
        F["frontend :3000"]
        A["api :3333"]
        W["worker"]
        IA["ia :3001"]
        DB[("postgres :5432<br/>sem porta publicada")]
        C["coletor :8001<br/>só interna"]
        P["painel :8080"]
      end
      SOCK[["/var/run/docker.sock"]]
      PROC[["/proc do host"]]
    end
    U((navegador)) -- ":3000" --> F
    U -- ":8080" --> P
    F -- "HTTP /api/*" --> A
    A -- "HTTP" --> IA
    A & W & IA -- "TCP 5432" --> DB
    P -- "HTTP /api/*" --> C
    C -- "GET de saúde a cada 3 s" --> A & IA & F & P
    C -. "Unix socket" .-> SOCK
    C -. "leitura de arquivo" .-> PROC
```

Cada container recebe um par de interfaces virtuais (`veth`), ligado à ponte da rede `origem_default`. Os containers se acham pelo nome do serviço, como `api` e `ia`, pelo DNS interno do Docker. Só quatro portas são publicadas na máquina: 3000, 3333, 3001 e 8080. O banco e o coletor ficam acessíveis apenas dentro da ponte.

### Fluxos de comunicação

| De | Para | Protocolo | O que passa | Quando |
|---|---|---|---|---|
| navegador | site | HTTPS em produção, HTTP no compose | páginas, JS, imagens | a cada navegação |
| site | API | HTTP, pelo rewrite `/api/*` | JSON do catálogo, carrinho, pedidos, sessão | a cada ação do usuário |
| API | IA | HTTP REST/JSON | recomendação, sentimento, classificação | ao abrir produto, home e painel admin |
| API, worker e IA | banco | protocolo do PostgreSQL sobre TCP, com TLS no Neon | consultas e transações | a cada requisição; o worker consulta a fila a cada 0,5 s |
| coletor | API, IA, site e painel | HTTP GET | checagem de saúde | a cada 3 s por serviço |
| coletor | Docker | HTTP sobre Unix socket | lista, inspeção e estatísticas dos containers | a cada 3 s, uma chamada por container |
| painel | coletor | HTTP REST/JSON | estado dos 4 níveis e eventos | a cada 2 s, com o painel aberto |

## 2. Requisitos de rede

Cada requisito sai de uma necessidade do marketplace e tem como ser verificado.

| # | Necessidade do negócio | Requisito de rede | Como verificar | Situação medida |
|---|---|---|---|---|
| RR-01 | O comprador desiste se a vitrine demora para abrir | `GET /produtos` com p95 abaixo de 500 ms para quem navega | carga e benchmark | API direta: p95 de 24 ms com 50 clientes. Pelo site, com o rewrite: p95 de 262 ms com 20 visitantes |
| RR-02 | A recomendação não pode travar a página do produto (RNF-02) | ida e volta API → IA → banco dentro de 2 s, o que obriga IA e banco na mesma região | timeout de 2 s na API e casos de IA lenta nos testes | IA na mesma rede: mediana de 1,6 ms. De Recife até Ohio: 177 ms de ida e volta por consulta |
| RR-03 | Peças únicas: uma requisição repetida ou perdida no checkout não pode vender além do estoque | transporte confiável e operação atômica no servidor; o cliente recebe erro claro se a resposta não chegar | testes de concorrência do FCCPD | perda de 0% em todos os cenários do benchmark; 50 compras simultâneas, exatamente 10 aprovadas |
| RR-04 | Dados de compradores e artesãos não podem ficar expostos | banco sem porta pública; em produção, só conexões com TLS e credencial | `compose.yaml` e `sslmode=require` no Neon | o Postgres do compose não publica porta |
| RR-05 | Sessão do comprador sem token roubável por script | HTTPS em produção, cookie `Secure` e `HttpOnly` e site e API na mesma origem | `sessao.test.js` e CT-30 | coberto pelos testes |
| RR-06 | Saber na hora quando um serviço cai | checagem de saúde de cada serviço a cada 3 s, com alerta de queda e de lentidão acima de 1 s | eventos do coletor | eventos "caiu", "voltou" e "resposta lenta" na tela 3 |
| RR-07 | Telemetria do monitor sem pesar na rede da loja | tráfego de monitoramento menor que o da loja e contido na rede interna | tela 4 do painel | cerca de 170 KB/s entre painel e coletor com um painel aberto, porque cada atualização traz o histórico inteiro; a loja sob carga passou de 20 MB/s |
| RR-08 | Instabilidade de rede aparece antes de virar queda | jitter das checagens abaixo de 50 ms e perda de pacotes abaixo de 1% nas interfaces | tela 4 e alerta de perda | jitter de 0,2 a 0,4 ms na rede do compose; nenhuma perda |

**Jitter:** o Origem não transmite áudio nem vídeo, então jitter baixo não é requisito de qualidade da experiência, como seria numa chamada. Aqui ele serve de sinal precoce: um jitter que sobe mostra uma rede ou um serviço instável antes de aparecer perda ou timeout.

**RR-07 tem uma melhoria possível:** o painel poderia pedir só a última amostra de cada nível e acrescentá-la ao próprio histórico, em vez de receber o histórico de 120 amostras a cada 2 s. Isso reduziria o tráfego de telemetria a poucos KB/s. Como o tráfego fica na rede interna e é pequeno perto do da loja, a mudança ficou registrada e não foi feita.

## 3. Protocolos e APIs

| Comunicação | Protocolo | Por que este | Alternativa descartada |
|---|---|---|---|
| navegador, site e API | HTTP/1.1 com REST e JSON; HTTPS em produção | é o que o navegador fala sem bibliotecas; JSON é lido direto pelo JavaScript; o contrato está em `backend/openapi.yaml`, com Swagger em `/docs` | GraphQL: flexível, mas a vitrine tem poucas telas e consultas previsíveis, e o Swagger atende a disciplina de Web |
| sessão | cookie `origem_sessao` com JWT, `HttpOnly`, `SameSite=Lax`, `Secure` em produção | o token não fica acessível a scripts; vai junto em toda requisição para a mesma origem (ADR-003) | token no `localStorage`: exposto a scripts injetados |
| API e IA | HTTP REST/JSON com limite de 2 s e fallback de popularidade | a IA é um serviço Python separado; HTTP permite testar com `curl` e subir uma IA falsa nos testes (ADR-004) | gRPC: mais rápido e tipado, mas exige gerar código nos dois lados para três rotas; o gargalo medido é o banco, não a serialização |
| serviços e banco | protocolo do PostgreSQL sobre TCP 5432, com TLS no Neon | nativo do banco, com transações, que o checkout exige | API HTTP do Neon: não tem transações interativas |
| API e worker | tabela de fila no PostgreSQL com `FOR UPDATE SKIP LOCKED` | não exige outro serviço na rede; a tarefa e o pedido são gravados na mesma transação | RabbitMQ ou Redis: mais um container e mais um ponto de falha, sem plano gratuito no Render |
| coletor e Docker | API HTTP do Docker sobre Unix socket | não abre porta de rede; o socket é montado só no coletor e só para leitura dos dados | `docker stats` pelo terminal: no Podman corta o primeiro caractere do nome |
| painel e coletor | HTTP REST/JSON, com o painel repassando `/api/*` | o navegador fala só com o painel; o coletor fica na rede interna | WebSocket: atualização instantânea, mas leitura a cada 2 s basta para o monitor e simplifica o painel |
| coletor e máquina | leitura de arquivos do `/proc` | métricas do próprio kernel, sem agente instalado no host | SNMP: exigiria um agente e não existe nos containers |

As rotas da loja estão em `docs/api.md` e `backend/openapi.yaml`. As do módulo de IA estão no `README.md` dele. As do coletor estão em `monitor/monitor/api_coletor.py`: `/saude`, `/coletor`, `/eventos` e `/nivel/{hardware|containers|servicos|rede}`.

## 4. Benchmark

`monitor/benchmark_rede.py` roda num container avulso da imagem do monitor, dentro da rede do compose. Assim ele mede o caminho real entre os containers, pela ponte, e não o loopback da máquina. Ele roda em toda execução da demonstração na CI, e o resultado fica no artefato `evidencias-demo-pi3`. A execução de 02/12/2026, no runner `ubuntu-24.04` do GitHub, está em [`benchmark-rede-resultado.md`](benchmark-rede-resultado.md).

### Latência, jitter e perda

200 requisições por serviço, uma a cada 20 ms:

| serviço | mediana | p95 | p99 | máximo | jitter | perda |
|---|---:|---:|---:|---:|---:|---:|
| api | 1,58 ms | 1,97 ms | 2,50 ms | 15,27 ms | 0,27 ms | 0% |
| ia | 1,56 ms | 1,90 ms | 2,34 ms | 4,51 ms | 0,18 ms | 0% |
| site | 2,34 ms | 2,98 ms | 5,11 ms | 5,37 ms | 0,39 ms | 0% |
| catálogo | 1,55 ms | 1,84 ms | 1,95 ms | 31,28 ms | 0,32 ms | 0% |

- **A rede entre containers não é o gargalo.** A mediana fica em 1,5 a 2,3 ms, e quase todo esse tempo é o processamento HTTP de cada serviço. O site é o mais lento porque o Next renderiza a página.
- **O p99 importa mais que o máximo.** Os máximos de 15 e 31 ms aparecem uma vez em 200 e são a primeira conexão ou uma pausa do coletor de lixo. O p99 fica abaixo de 5,2 ms em todos os serviços.
- **O jitter é baixo e estável**, de 0,18 a 0,39 ms, cerca de 12% a 21% da mediana. A ponte virtual não introduz variação.
- **A perda foi zero** nas 800 requisições.

### Vazão no catálogo, nos três cenários

`GET /produtos`, 15 s por cenário:

| cenário | clientes | requisições/s | vazão | mediana | p95 | perda |
|---|---:|---:|---:|---:|---:|---:|
| baixo | 1 | 1.400 | 11,9 MB/s | 0,7 ms | 0,8 ms | 0% |
| moderado | 10 | 2.407 | 20,4 MB/s | 4,0 ms | 5,4 ms | 0% |
| alto | 50 | 2.547 | 21,6 MB/s | 19,0 ms | 24,3 ms | 0% |

- **Cada resposta tem cerca de 8,7 KB:** 11,9 MB/s divididos por 1.400 requisições por segundo. É o catálogo inteiro em JSON, servido do cache da API.
- **A vazão satura entre 10 e 50 clientes.** De 1 para 10 clientes ela sobe 72%. De 10 para 50, só 6%. A partir daí, mais clientes só aumentam a fila.
- **A latência sob carga segue a Lei de Little**, tempo na fila = clientes ÷ vazão. Com 10 clientes: 10 ÷ 2.407 = 4,2 ms, e a mediana medida foi 4,0 ms. Com 50: 50 ÷ 2.547 = 19,6 ms, e a mediana medida foi 19,0 ms. A latência cresce porque as requisições esperam na fila, não porque a rede ficou lenta.
- **O limite é de CPU, não de rede.** 21,6 MB/s são cerca de 173 Mbit/s, bem abaixo do que uma ponte virtual aguenta. O Node executa o JavaScript numa thread só, e o cliente do benchmark, em Python, também disputa a CPU do mesmo runner. Para ir além, o caminho é mais instâncias da API, como no cenário alto do plano.
- **Pelo site o custo é maior.** Na carga da demonstração, 20 visitantes passando pelo site, com o rewrite do Next e rotas que chamam a IA, tiveram mediana de 18 ms e p95 de 262 ms, contra p95 de 24 ms chamando a API direto com 50 clientes. O salto extra pelo Next e as rotas de recomendação, que consultam o banco várias vezes, pesam mais que a rede.

### Limitações

- Cliente e servidores estão na mesma máquina, ligados por uma ponte virtual. O benchmark mede o custo da pilha de rede e dos serviços, não o de uma rede física. Em produção, a ida e volta pela internet domina: os 177 ms de Recife até Ohio são cerca de 100 vezes a mediana interna.
- A perda medida é de requisições HTTP. O TCP retransmite pacotes perdidos, então uma perda de pacotes vira atraso antes de virar falha. A perda de pacotes de cada interface aparece na tela 4 do painel.
- Uma execução, num runner compartilhado do GitHub. Os números variam entre execuções, e cada execução da demonstração gera os seus.

## 5. Painel de rede

A tela 4 do painel, **Rede**, mostra métricas reais, lidas pelo coletor a cada 2 s:

- **Tráfego da máquina:** bytes recebidos e enviados por segundo nas interfaces físicas, erros e descartes do último intervalo e o histórico.
- **Qualidade de cada serviço:** latência da última checagem, latência média, jitter e perda nas últimas 20 checagens.
- **Interfaces:** cada interface da máquina, classificada em física, ponte ou container, com vazão, pacotes por segundo e perda.

O coletor lê `/proc/1/net/dev`, a rede da máquina, e não `/proc/net/dev`, que dentro do container seria a rede do próprio coletor. Quando uma interface física ou de ponte perde 1% ou mais dos pacotes num intervalo, o coletor registra um alerta, que aparece na linha do tempo de eventos. O código está em `monitor/monitor/rede.py`, e os testes em `monitor/testes/test_rede.py`, com um `/proc/1/net/dev` falso.

## 6. Plano de implantação e migração

Os três cenários são os mesmos do benchmark de vazão. Os preços são em dólares por mês, consultados em 02/12/2026 nas páginas oficiais de [Render](https://render.com/pricing), [Neon](https://neon.com/pricing) e [Vercel](https://vercel.com/pricing). Eles mudam com frequência e precisam ser conferidos antes de contratar. O Render cobra à parte uma taxa de workspace, que não está nas contas.

| | Baixo | Moderado | Alto |
|---|---|---|---|
| Quando | semestre letivo e demonstração; poucos acessos por dia | loja em operação, com vendas todos os dias | campanhas e picos, dezenas de compradores ao mesmo tempo |
| Carga de referência | 1 cliente simultâneo | 10 clientes simultâneos | 50 clientes simultâneos ou mais |
| Site | Vercel Hobby, US$ 0 | Vercel Pro, US$ 20 | Vercel Pro, US$ 20, mais US$ 0,15/GB acima de 1 TB de transferência |
| API | Render Free, US$ 0, com o worker embutido | Render Starter, 512 MB e 0,5 CPU, US$ 7 | Render Standard, 2 GB e 1 CPU, 2 instâncias, US$ 50 |
| Worker | dentro da API | serviço próprio, Starter, US$ 7 | serviço próprio, Standard, US$ 25 |
| IA | Render Free, US$ 0 | Render Standard, US$ 25, porque precisa de mais de 512 MB | Render Standard, 2 instâncias, US$ 50 |
| Banco | Neon Free, US$ 0 | Neon Launch, por uso; a estimativa da própria Neon para um banco pequeno é de US$ 15 | Neon Scale, US$ 0,222 por CU-hora; 2 CU o mês todo dão cerca de US$ 324 |
| **Total estimado** | **US$ 0** | **cerca de US$ 74** | **cerca de US$ 469** |
| Limitações | o Render gratuito dorme depois de 15 min, e o primeiro acesso leva cerca de 1 min; o plano Hobby da Vercel não permite uso comercial | uma instância de cada serviço: uma queda derruba a loja até o reinício | custo mais alto; precisa de sessão sem estado, que a API já tem, porque cada requisição pode cair numa instância diferente |

### Quando migrar

A decisão usa as métricas que o próprio monitor já mostra:

- **Do baixo para o moderado:** quando a loja passa a vender de verdade, porque o plano Hobby da Vercel não permite uso comercial; ou quando o primeiro acesso de 1 min começa a custar vendas, o que aparece na tela 3 como serviço lento ou fora do ar depois de períodos parados.
- **Do moderado para o alto:** quando, nos horários de pico, a CPU da API fica acima de 70% por vários minutos, o p95 da vitrine passa de 500 ms, que é o RR-01, ou aparecem alertas de memória acima de 80%. O benchmark mostrou que a vazão de uma instância satura entre 10 e 50 clientes; a partir daí, só mais instâncias aumentam a vazão.

### Como migrar

Tudo que depende do provedor fica em variáveis de ambiente (ADR-005), então nenhum cenário exige mudança de código.

1. **Ensaiar:** subir o cenário novo numa branch do Neon e em serviços de teste no Render; rodar `monitor/demos/carga.sh` e `monitor/benchmark_rede.py` contra eles e o CT-35 do Plano de Testes.
2. **Banco:** a troca de plano no Neon é feita no mesmo projeto e no mesmo endereço, sem migrar dados.
3. **API e IA:** trocar o `plan:` no `render.yaml` e o número de instâncias. O Render sobe a nova instância antes de derrubar a antiga, então a troca não tira o site do ar.
4. **Worker:** criar o serviço de worker e mudar `WORKER_EMBUTIDO` para `false` na API, nessa ordem. Por algum tempo os dois consomem a fila juntos, o que é seguro por causa do `SKIP LOCKED`.
5. **Site:** mudar o plano da Vercel não muda o domínio nem o rewrite.
6. **Voltar atrás:** cada passo é desfeito voltando o plano anterior; o banco não muda de lugar em nenhum cenário.
7. **Conferir depois:** acompanhar as telas 2, 3 e 4 do painel e repetir o benchmark.
