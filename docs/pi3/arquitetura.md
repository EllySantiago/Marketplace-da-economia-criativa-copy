# Arquitetura · PI 3 (AED + Infraestrutura de Software)

O Origem é a aplicação monitorada. Tudo sobe junto pelo `compose.yaml` da raiz: os cinco serviços do Origem, o coletor e o painel. O fluxo é o do enunciado: **App → monitorada por → Coletor → Eventos → Painel**.

## Containers

```mermaid
flowchart LR
    U((navegador))

    subgraph Origem["Origem · aplicação monitorada"]
      F["frontend<br/>Next.js · :3000<br/>512 MB"]
      A["api<br/>Node/Express · :3333<br/>256 MB"]
      W["worker<br/>fila do banco<br/>128 MB"]
      IA["ia<br/>BentoML · :3001<br/>768 MB"]
      DB[("postgres<br/>512 MB<br/>sem porta na máquina")]
      F -- "/api/* (rewrite)" --> A
      A --> DB
      A -- "recomendações, sentimento<br/>e classificação (2 s)" --> IA
      IA --> DB
      W -- "SKIP LOCKED" --> DB
    end

    subgraph Monitor["Monitor"]
      C["coletor<br/>threads · :8001 interna<br/>128 MB"]
      P["painel<br/>3 telas · :8080<br/>128 MB"]
      E[("eventos.jsonl<br/>volume eventos")]
      C --> E
      P -- "/api/* repassado" --> C
    end

    PROC[["/proc do host<br/>somente leitura"]]
    SOCK[["socket do Docker<br/>ou do Podman"]]

    U --> F
    U --> P
    PROC -. "nível 1: hardware e SO" .-> C
    SOCK -. "nível 2: containers" .-> C
    C -. "nível 3: health check HTTP" .-> A & IA & F & P

    ES["estressor · 64 MB<br/>perfil demo"]
```

| Serviço | Imagem | Porta | `mem_limit` | Papel |
|---|---|---|---|---|
| postgres | `postgres:16-alpine` | só na rede interna | 512 MB | banco do Origem, com o schema e o seed de `backend/sql/` |
| api | `backend/Dockerfile` | 3333 | 256 MB | API REST |
| worker | `backend/Dockerfile` | — | 128 MB | consome a fila de tarefas do banco |
| ia | `ia-recomendacao/Dockerfile` | 3001 | 768 MB | recomendação, sentimento e classificação |
| frontend | `frontend/Dockerfile` | 3000 | 512 MB | site; reescreve `/api/*` para a API |
| coletor | `monitor/Dockerfile` | 8001, só interna | 128 MB | threads de coleta, eventos e alertas |
| painel | `monitor/Dockerfile` | 8080 | 128 MB | as três telas |
| estressor | `monitor/Dockerfile` | — | 64 MB | só no perfil `demo`: aloca memória até o OOM Killer agir |

## Dentro do coletor

```mermaid
flowchart LR
    H["thread hardware<br/>/proc a cada 2 s"] --> B
    K["thread containers<br/>API do Docker a cada 3 s"] --> B
    S["thread serviços<br/>GET de saúde a cada 3 s"] --> B
    R["thread rede<br/>/proc/1/net/dev a cada 2 s"] --> B
    B[["FilaCircular própria<br/>Lock + Condition"]] --> CO["thread consumidora"]
    CO --> EST["Estado<br/>TabelaHash por nível +<br/>FilaCircular de histórico"]
    CO --> AN["analisador<br/>limiares 80% e 95%,<br/>histerese em 70%"]
    AN --> EV["RegistroDeEventos<br/>FilaCircular dos últimos 300"]
    EV --> J[("eventos.jsonl")]
    EST --> API["API do coletor (FastAPI)"]
    EV --> API
```

- **Produtor e consumidor:** as três threads produtoras colocam amostras no buffer, que é a `FilaCircular` própria com `threading.Lock` e `threading.Condition`. Uma thread consumidora retira, guarda no estado e passa para o analisador. Quando o buffer enche, a amostra mais antiga é descartada, para a memória do coletor ficar constante.
- **Memória e OOM:** o analisador compara o uso de cada container com o `mem_limit`. Gera alerta de atenção em 80%, crítico em 95% e um evento de normalização abaixo de 70%, para não piscar perto do limite. Também registra `OOMKilled`, reinícios e quedas de serviço.
- **Leitura do SO:** o nível 1 vem do `/proc` do host montado em `/host/proc`, sem comandos externos: `/proc/stat` para a CPU, `/proc/meminfo` para a memória, `/proc/[pid]/status` para processos e threads, `/proc/loadavg` e `/proc/uptime`. O disco vem de `statvfs` sobre os pontos de montagem listados em `/proc/1/mounts`, com a raiz do host montada em `/host/root`.

## As telas do painel

| Tela | O que mostra | De onde vem |
|---|---|---|
| 1 · Hardware e SO | CPU por núcleo, memória, disco, processos, threads, carga e tempo ligado | thread de hardware, pelo `/proc` |
| 2 · Containers | status, health, CPU, memória com uso e limite, reinícios e OOMKilled; ordenável por merge sort | thread de containers, pela API do Docker |
| 3 · Serviços | health check, tempo de resposta, tempo no ar e a linha do tempo de eventos, que pode ser reordenada por gravidade com quick sort | thread de serviços e registro de eventos |
| 4 · Rede | tráfego da máquina, vazão, pacotes e perda por interface; latência média, jitter e perda de cada serviço | thread de rede, por `/proc/1/net/dev`, e as últimas checagens de cada serviço |

## CI

O workflow `.github/workflows/testes.yml` roda em todo PR e em todo push na `main`. Os jobs `api`, `ia`, `fccpd` e `e2e` testam o Origem. Os jobs `pi3` e `compose` são os do PI 3: testes de `estruturas/` e `monitor/`, as demonstrações, o benchmark rápido e o `docker compose build` de todas as imagens.
