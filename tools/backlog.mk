# backlog-browser — доска задач docs/tasks в браузере (http://127.0.0.1:6420), остановить — Ctrl+C.
#   make backlog-browser        make backlog-browser ARGS="--port 7000 --no-open"

.PHONY: backlog-browser

backlog-browser:
	@cd docs/tasks && backlog browser $(ARGS)
