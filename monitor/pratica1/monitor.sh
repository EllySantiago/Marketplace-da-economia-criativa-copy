#!/usr/bin/env bash
# Prática 1 do PI 3 (Infraestrutura de Software): monitor da máquina em shell.
#
# Lê o /proc a cada INTERVALO segundos e mostra CPU por núcleo, memória, disco,
# número de processos e de threads e os 5 processos que mais usam memória.
# Também grava cada amostra numa linha CSV, para comparar depois.
#
# Uso: ./monitor.sh [intervalo_em_s] [amostras] [arquivo.csv]
#      ./monitor.sh 2 5 amostras.csv   → 5 amostras, uma a cada 2 s
#      amostras 0 = até Ctrl+C
# Variável PROC aponta outro /proc (o coletor do Compose usa /host/proc) e DISCO, o disco medido.
set -euo pipefail

INTERVALO="${1:-2}"
AMOSTRAS="${2:-0}"
CSV="${3:-monitor.csv}"
PROC="${PROC:-/proc}"
ALERTA_MEMORIA="${ALERTA_MEMORIA:-80}"   # % de memória usada que gera alerta
DISCO="${DISCO:-/}"                      # ponto de montagem medido (no Bazzite a raiz é só leitura: use DISCO=/var)

[[ "$INTERVALO" =~ ^[0-9]+([.][0-9]+)?$ ]] || { echo "intervalo inválido: $INTERVALO" >&2; exit 2; }
[[ "$AMOSTRAS" =~ ^[0-9]+$ ]] || { echo "número de amostras inválido: $AMOSTRAS" >&2; exit 2; }

# Linhas "cpuN" do /proc/stat: nome, tempo ocupado e tempo total, em jiffies.
ler_cpu() {
  awk '/^cpu[0-9]+ / { ocioso = $5 + $6; total = 0; for (i = 2; i <= NF; i++) total += $i; print $1, total - ocioso, total }' "$PROC/stat"
}

uso_de_memoria() {
  awk '/^MemTotal:/ { t = $2 } /^MemAvailable:/ { d = $2 } END { printf "%d %d %.1f\n", (t - d) / 1024, t / 1024, 100 * (t - d) / t }' "$PROC/meminfo"
}

contar_processos_e_threads() {
  local processos=0 threads=0 n
  for status in "$PROC"/[0-9]*/status; do
    n=$(awk '/^Threads:/ { print $2 }' "$status" 2>/dev/null) || continue   # o processo pode ter terminado
    [[ -n "$n" ]] || continue
    processos=$((processos + 1))
    threads=$((threads + n))
  done
  echo "$processos $threads"
}

top_memoria() {
  for status in "$PROC"/[0-9]*/status; do
    awk '/^Name:/ { nome = $2 } /^Pid:/ { pid = $2 } /^VmRSS:/ { print $2, pid, nome }' "$status" 2>/dev/null || true
  done | sort -rn | head -5 | awk '{ printf "    %-8s %-20s %8.1f MB\n", $2, $3, $1 / 1024 }'
}

[[ -f "$CSV" ]] || echo "instante,cpu_media_pct,mem_usada_mb,mem_total_mb,mem_pct,disco_pct,processos,threads" > "$CSV"
trap 'echo; echo "Encerrado. Amostras em $CSV."; exit 0' INT TERM

anterior="$(ler_cpu)"
feitas=0
while :; do
  sleep "$INTERVALO"
  atual="$(ler_cpu)"
  instante="$(date '+%Y-%m-%d %H:%M:%S')"
  # CPU de cada núcleo = variação do tempo ocupado ÷ variação do tempo total.
  por_nucleo="$(paste -d' ' <(echo "$anterior") <(echo "$atual") |
    awk '{ dt = $6 - $3; printf "%s %.1f\n", $1, (dt > 0 ? 100 * ($5 - $2) / dt : 0) }')"
  media="$(echo "$por_nucleo" | awk '{ s += $2 } END { printf "%.1f", s / NR }')"
  read -r mem_usada mem_total mem_pct <<< "$(uso_de_memoria)"
  disco="$(df -P "$DISCO" | awk 'NR == 2 { sub("%", "", $5); print $5 }')"
  read -r processos threads <<< "$(contar_processos_e_threads)"

  echo "=== $instante ==="
  echo "CPU por núcleo:"
  echo "$por_nucleo" | awk '{ printf "  %-6s %5.1f%%\n", $1, $2 }'
  echo "CPU média: ${media}%"
  echo "Memória: ${mem_usada} MB de ${mem_total} MB (${mem_pct}%)"
  if awk -v p="$mem_pct" -v l="$ALERTA_MEMORIA" 'BEGIN { exit !(p >= l) }'; then
    echo "  ALERTA: memória acima de ${ALERTA_MEMORIA}%"
  fi
  echo "Disco $DISCO: ${disco}% usado"
  echo "Processos: $processos · threads: $threads"
  echo "5 processos que mais usam memória:"
  top_memoria
  echo

  echo "$instante,$media,$mem_usada,$mem_total,$mem_pct,$disco,$processos,$threads" >> "$CSV"
  anterior="$atual"
  feitas=$((feitas + 1))
  if (( AMOSTRAS > 0 && feitas >= AMOSTRAS )); then break; fi
done
echo "Amostras em $CSV."
