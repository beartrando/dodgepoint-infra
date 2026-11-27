#!/usr/bin/env bash
# Создаёт/обновляет дашборды проекта в Grafana через HTTP API.
#
# Дашборды: services/observability/grafana/dashboards/*.json (uid внутри файла —
# ключ обновления). Все кладутся в папку GRAFANA_FOLDER (создаётся, если её нет).
#
# Окружение:
#   GRAFANA_URL       адрес Grafana (по умолчанию https://grafana.beartrando.org)
#   GRAFANA_TOKEN     токен service account (роль Editor) — предпочтительно
#   GRAFANA_USER / GRAFANA_PASSWORD — basic auth, если токена нет
#   GRAFANA_FOLDER    название папки (по умолчанию Dodgepoint)
#   GRAFANA_FOLDER_UID uid папки (по умолчанию dodgepoint)
set -euo pipefail

DASHBOARDS_DIR=${1:-services/observability/grafana/dashboards}
GRAFANA_URL=${GRAFANA_URL:-https://grafana.beartrando.org}
GRAFANA_FOLDER=${GRAFANA_FOLDER:-Dodgepoint}
GRAFANA_FOLDER_UID=${GRAFANA_FOLDER_UID:-dodgepoint}

if [[ -n "${GRAFANA_TOKEN:-}" ]]; then
    AUTH=(-H "Authorization: Bearer ${GRAFANA_TOKEN}")
elif [[ -n "${GRAFANA_USER:-}" && -n "${GRAFANA_PASSWORD:-}" ]]; then
    AUTH=(-u "${GRAFANA_USER}:${GRAFANA_PASSWORD}")
else
    echo "GRAFANA_TOKEN или GRAFANA_USER/GRAFANA_PASSWORD не заданы" >&2
    exit 1
fi

api() {
    # api METHOD PATH [BODY] → печатает тело ответа, код ответа — в $STATUS
    local method=$1 path=$2 body=${3:-}
    local out
    out=$(curl -sS -X "$method" "${AUTH[@]}" -H "Content-Type: application/json" \
        ${body:+--data-binary "$body"} -w $'\n%{http_code}' "${GRAFANA_URL}${path}")
    STATUS=${out##*$'\n'}
    printf '%s' "${out%$'\n'*}"
}

# Папка
api GET "/api/folders/${GRAFANA_FOLDER_UID}" >/dev/null
if [[ "$STATUS" == "404" ]]; then
    body=$(node -e 'console.log(JSON.stringify({uid: process.argv[1], title: process.argv[2]}))' \
        "$GRAFANA_FOLDER_UID" "$GRAFANA_FOLDER")
    resp=$(api POST /api/folders "$body")
    [[ "$STATUS" == "200" ]] || { echo "[x] папка не создана ($STATUS): $resp" >&2; exit 1; }
    echo "[+] папка ${GRAFANA_FOLDER} создана"
elif [[ "$STATUS" != "200" ]]; then
    echo "[x] Grafana ответила $STATUS на запрос папки (проверь адрес и доступ)" >&2
    exit 1
fi

# Дашборды
shopt -s nullglob
files=("$DASHBOARDS_DIR"/*.json)
[[ ${#files[@]} -gt 0 ]] || { echo "[x] нет дашбордов в $DASHBOARDS_DIR" >&2; exit 1; }

for file in "${files[@]}"; do
    body=$(node -e '
        const fs = require("fs");
        const dashboard = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        delete dashboard.id;
        delete dashboard.version;
        console.log(JSON.stringify({
            dashboard,
            folderUid: process.argv[2],
            overwrite: true,
            message: "make grafana-dashboards-publish",
        }));
    ' "$file" "$GRAFANA_FOLDER_UID")

    resp=$(api POST /api/dashboards/db "$body")

    if [[ "$STATUS" != "200" ]]; then
        echo "[x] $file: $STATUS $resp" >&2
        exit 1
    fi

    url=$(node -e 'console.log(JSON.parse(process.argv[1]).url ?? "")' "$resp")
    echo "[✓] $file → ${GRAFANA_URL}${url}"
done
