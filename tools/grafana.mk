# grafana — дашборды проекта в Grafana.
# Дашборды хранятся в services/observability/grafana/dashboards и создаются/обновляются
# в Grafana через HTTP API (tools/grafana/publish-dashboards.sh) — ключ обновления uid в файле.

GRAFANA_DASHBOARDS_DIR := services/observability/grafana/dashboards

.PHONY: grafana-dashboards-check grafana-dashboards-publish

## Проверить, что дашборды — валидный JSON с uid
grafana-dashboards-check:
	@for f in $(GRAFANA_DASHBOARDS_DIR)/*.json; do \
		node -e 'const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (!d.uid) throw new Error("uid is missing")' "$$f" \
			|| { echo "\033[1;31m[x] invalid dashboard: $$f\033[0m"; exit 1; }; \
	done
	@echo "\033[1;32m[✓] dashboards are valid\033[0m"

## Создать/обновить дашборды в Grafana (папка Dodgepoint)
## Использование: GRAFANA_TOKEN=... make grafana-dashboards-publish [GRAFANA_URL=...]
##   или GRAFANA_USER=... GRAFANA_PASSWORD=... make grafana-dashboards-publish
grafana-dashboards-publish: grafana-dashboards-check
	@tools/grafana/publish-dashboards.sh $(GRAFANA_DASHBOARDS_DIR)
