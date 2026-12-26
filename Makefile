include tools/make/main.mk
include tools/play-publish.mk
include tools/grafana.mk
include tools/media.mk
include tools/match.mk
include tools/backlog.mk

FLUTTER_SERVICES := front

GIT_BASE := services/server/auth services/server/gateway services/server/profile

PROJECT_PREFIX := dodgepoint
