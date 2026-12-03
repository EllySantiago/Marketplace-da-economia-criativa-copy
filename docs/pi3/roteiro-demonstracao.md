# Roteiro da demonstração ao vivo · PI 3 (AV2, 03/12)

O enunciado pede quatro coisas na demonstração: **deploy pelo pipeline, carga, alertas e visão de arquitetura**.
O roteiro segue essa ordem e leva cerca de 12 minutos. A divisão de quem fala cada parte fica com a equipe.

## Antes da apresentação

- [ ] `git pull` na `main` e `docker compose up -d --build` na raiz (no Podman: `DOCKER_BUILDKIT=0` antes).
- [ ] `docker compose ps`: todos `healthy`, menos o `worker`, que não tem healthcheck.
- [ ] Abas abertas: site em `http://localhost:3000`, painel em `http://localhost:8080`, o README e
      [`arquitetura.md`](arquitetura.md) no GitHub, e a aba **Actions** do repositório.
- [ ] Disparar o workflow **Demonstração PI 3** à mão (Actions → Demonstração PI 3 → Run workflow) uns 20 minutos
      antes, para ter uma execução verde e recente para mostrar. Ele leva de 10 a 15 minutos.
- [ ] Dois terminais abertos: um na raiz do repositório e outro em `monitor/`.

## 1. Visão de arquitetura (2 min)

Mostrar o diagrama de [`arquitetura.md`](arquitetura.md).

- O Origem é a aplicação monitorada: frontend, API, worker, IA e Postgres, cada um num container com `mem_limit`.
- O fluxo segue o enunciado: **App → monitorada por → Coletor → Eventos → Painel**.
- Dentro do coletor, as threads de hardware, containers, serviços e rede colocam as leituras na `FilaCircular`
  própria, protegida por `Lock` e `Condition`. Uma thread consumidora agrega os dados e gera os eventos.
- Stack e justificativa: seção "PI 3" do README.

## 2. Deploy pelo pipeline (3 min)

Na aba Actions:

- **Testes** (`testes.yml`), em todo PR e todo push na `main`. O job `pi3` roda os testes de `estruturas/` e
  `monitor/`, as duas demonstrações e o benchmark rápido. O job `compose` faz o build de todas as imagens.
- **Demonstração PI 3** (`demo-pi3.yml`), na execução disparada antes: sobe o `compose.yaml` inteiro no runner, gera
  carga, provoca o OOM Killer e guarda como artefato os eventos e os prints do painel. O resumo da execução mostra a
  carga, o benchmark de rede e os eventos.
- Se perguntarem sobre CD para a nuvem: o site está no Vercel e a API e a IA no Render, mas o deploy dos containers
  na nuvem é bônus e não foi feito.

## 3. Painel e carga (3 min)

No painel em `localhost:8080`:

1. **Tela 1 · Hardware / SO:** CPU por núcleo, memória, disco, processos e threads, lidos do `/proc` da máquina.
2. No terminal da raiz, gerar carga na loja:
   ```bash
   ./monitor/demos/carga.sh http://localhost:3000/api 60 20
   ```
3. **Tela 2 · Containers:** a CPU da `api`, da `ia` e do `frontend` sobe. Mostrar a memória contra o limite, os
   reinícios e a ordenação por CPU ou memória, que usa o merge sort próprio.
4. **Tela 3 · Serviços:** health check, tempo de resposta e tempo no ar de cada serviço.
5. **Tela 4 · Rede:** tráfego e qualidade de cada serviço.

## 4. Alertas e OOM Killer (2 min)

```bash
docker compose --profile demo up estressor
```

O `estressor` tem limite de 64 MB e aloca memória até ser morto. Na tela 3, a linha do tempo mostra, em ordem:
"memória alta: 80%", "memória crítica", "status: running → exited" e "morto pelo OOM Killer (código 137)".

Para mostrar um serviço caindo e voltando, se sobrar tempo:

```bash
docker compose stop ia    # gera "caiu"
docker compose start ia   # gera "voltou"
```

## 5. AED e concorrência (2 min)

No terminal em `monitor/`:

```bash
uv run python demos/race_condition.py       # 50 compradores e 10 unidades: sem trava vende além do estoque, com trava exatamente 10
uv run python demos/produtor_consumidor.py  # FilaCircular bloqueante, sem pedidos perdidos nem duplicados
```

Em seguida, mostrar o [mapa de técnicas](mapa-de-tecnicas.md) e a tabela do
[benchmark e da análise de complexidade](complexidade.md).

## Plano B

- **Compose não sobe ou a máquina trava:** apresentar pela execução verde da Demonstração PI 3. Os prints das telas,
  os eventos e o OOM estão no artefato `evidencias-demo-pi3`.
- **Estressor demora a ser registrado:** o coletor percorre os containers em ciclos. Esperar a volta seguinte ou
  subir com `ESTRESSOR_PAUSA_S=2`, como na CI.
- **Sem internet:** tudo das seções 3 a 5 roda local. Só a seção 2 depende do GitHub.
