# match — матч без игроков (TASK-97): запуск, остановка, список. Команда выполняется
# в работающем контейнере matchmaking, поэтому запускать там, где он поднят.
#   make match ARGS="start --bots 12 --duration 300 --loop --private"
#   make match ARGS="keep --bots 12"   — постоянный бой (TASK-202); выключить: ARGS="unkeep"
#   make match ARGS="stop"        make match ARGS="list"        make match

MATCHMAKING_CONTAINER ?= dodgepoint-matchmaking

.PHONY: match

match:
	@docker exec $(MATCHMAKING_CONTAINER) sh -c '\
		if [ -f dist/cli/match.js ]; then exec node dist/cli/match.js "$$@"; fi; \
		cd services/server/matchmaking && exec npx ts-node --transpile-only -r tsconfig-paths/register src/cli/match.ts "$$@"' match $(ARGS)
