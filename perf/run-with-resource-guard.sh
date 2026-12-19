#!/usr/bin/env bash
set -euo pipefail

: "${CONFIRM_ISOLATED:?Set CONFIRM_ISOLATED=YES for a disposable local environment}"
[[ "$CONFIRM_ISOLATED" == "YES" ]] || { echo "Refusing to run without CONFIRM_ISOLATED=YES" >&2; exit 2; }
: "${BASE_URL:?Set BASE_URL=http://127.0.0.1:3000}"
[[ "$BASE_URL" =~ ^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?$ ]] || {
  echo "Refusing non-local BASE_URL." >&2
  exit 2
}

CPU_LIMIT="${LOADTEST_CPU_LIMIT:-90}"
MEMORY_MIN_KB="${LOADTEST_MIN_AVAILABLE_KB:-524288}"
DISK_LIMIT="${LOADTEST_DISK_LIMIT:-90}"
child=''
stop_child() { [[ -z "$child" ]] || kill -TERM "$child" 2>/dev/null || true; }
trap stop_child INT TERM

cpu_sample() {
  awk '/^cpu / {total=0; for(i=2;i<=NF;i++) total+=$i; idle=$5+$6; print total, idle; exit}' /proc/stat
}

read -r old_total old_idle < <(cpu_sample)
k6 run perf/loadtest.js &
child=$!
echo "k6 started (pid=$child); watching host CPU, available memory, and root disk."

while kill -0 "$child" 2>/dev/null; do
  sleep 5
  read -r new_total new_idle < <(cpu_sample)
  total_delta=$((new_total-old_total))
  idle_delta=$((new_idle-old_idle))
  old_total=$new_total
  old_idle=$new_idle
  cpu=0
  if (( total_delta > 0 )); then cpu=$((100*(total_delta-idle_delta)/total_delta)); fi
  memory_kb=$(awk '/^MemAvailable:/ {print $2; exit}' /proc/meminfo)
  disk=$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')
  echo "host cpu=${cpu}% available_mem=${memory_kb}KB root_disk=${disk}%"
  if (( cpu >= CPU_LIMIT || memory_kb <= MEMORY_MIN_KB || disk >= DISK_LIMIT )); then
    echo "Stopping load: a configured host resource guard was reached." >&2
    kill -TERM "$child" 2>/dev/null || true
    wait "$child" || true
    exit 3
  fi
done

wait "$child"
