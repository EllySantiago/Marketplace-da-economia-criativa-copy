#!/usr/bin/env bash
# Gera carga de leitura no Origem para a demonstração do monitor (PI 3).
#
# Vários "visitantes" em paralelo abrem a vitrine, buscam, abrem produtos e
# pedem recomendações e o sentimento das avaliações, que passam pela API, pelo
# módulo de IA e pelo banco. Só faz GET: não grava nada.
#
# Uso: ./carga.sh [url_base] [segundos] [visitantes]
#      ./carga.sh http://localhost:3000/api 60 20
# Com o painel aberto em http://localhost:8080, a CPU dos containers sobe na
# tela 2 e o tempo de resposta dos serviços aparece na tela 3.
set -euo pipefail

BASE="${1:-http://localhost:3000/api}"
DURACAO="${2:-60}"
VISITANTES="${3:-20}"
SAIDA="$(mktemp -d)"
trap 'rm -rf "$SAIDA"' EXIT

[[ "$DURACAO" =~ ^[0-9]+$ && "$VISITANTES" =~ ^[0-9]+$ ]] || { echo "uso: $0 [url_base] [segundos] [visitantes]" >&2; exit 2; }
curl -sf "$BASE/produtos" > "$SAIDA/produtos.json" || { echo "a API não respondeu em $BASE/produtos" >&2; exit 1; }

# Ids e um termo de busca tirados do próprio catálogo.
mapfile -t IDS < <(grep -o '"id":[0-9]*' "$SAIDA/produtos.json" | cut -d: -f2 | sort -un)
(( ${#IDS[@]} > 0 )) || { echo "catálogo vazio" >&2; exit 1; }
TERMOS=(ceramica bordado renda madeira couro barro)

visitante() {
  local fim=$(( $(date +%s) + DURACAO )) n=0 id caminho
  while (( $(date +%s) < fim )); do
    id="${IDS[RANDOM % ${#IDS[@]}]}"
    case $(( n % 6 )) in
      0) caminho="/produtos" ;;
      1) caminho="/produtos?busca=${TERMOS[RANDOM % ${#TERMOS[@]}]}" ;;
      2) caminho="/produtos/$id" ;;
      3) caminho="/recomendacoes/produtos/$id" ;;
      4) caminho="/produtos/$id/sentimento" ;;
      5) caminho="/filtros" ;;
    esac
    # Uma linha por requisição: código HTTP e tempo total em segundos.
    curl -s -o /dev/null -w '%{http_code} %{time_total}\n' --max-time 10 "$BASE$caminho" || echo "000 10"
    n=$(( n + 1 ))
  done > "$SAIDA/visitante-$1.txt"
}

echo "Carga: $VISITANTES visitantes por $DURACAO s em $BASE (${#IDS[@]} produtos no catálogo)"
for v in $(seq 1 "$VISITANTES"); do visitante "$v" & done
wait

cat "$SAIDA"/visitante-*.txt | sort -k2 -n | awk -v d="$DURACAO" '
  { n++; t[n] = $2; if ($1 !~ /^2/) erros++ }
  END {
    if (n == 0) { print "nenhuma requisição feita"; exit 1 }
    printf "Requisições: %d em %d s (%.1f por segundo)\n", n, d, n / d
    printf "Erros (fora de 2xx): %d (%.1f%%)\n", erros, 100 * erros / n
    p95 = int(n * 0.95); if (p95 < 1) p95 = 1
    printf "Tempo de resposta: mediana %.0f ms, p95 %.0f ms, máximo %.0f ms\n", 1000 * t[int((n + 1) / 2)], 1000 * t[p95], 1000 * t[n]
  }'
