# play-publish — CLI Google Play Developer API (tools/play-publish)
# Документация: tools/play-publish/README.md

PLAY_PUBLISH_PKG := @tools/play-publish
PLAY_PUBLISH := node tools/play-publish/dist/index.js
PLAY_PUBLISH_KEY_FILE ?= ../secret/keys/googlePlay/google-play-key.json

.PHONY: play-build play-help play-status play-release-wait play-listing-sync play-testers-sync

## Собрать CLI (tsc → dist)
play-build:
	pnpm --filter $(PLAY_PUBLISH_PKG) build

## Помощь CLI
play-help:
	$(PLAY_PUBLISH) --help

## Статус приложения: треки/релизы, AAB, listing
## Использование: make play-status
play-status:
	GOOGLE_PLAY_KEY_FILE=$(PLAY_PUBLISH_KEY_FILE) $(PLAY_PUBLISH) status

## Ждать принятия релиза Play (для CI-верификации, exit 1 при отказе/таймауте)
## Использование: make play-release-wait track=internal [version-code=42] [timeout=600] [interval=15]
play-release-wait:
	GOOGLE_PLAY_KEY_FILE=$(PLAY_PUBLISH_KEY_FILE) $(PLAY_PUBLISH) release-wait \
		--track $(track) \
		$(if $(version-code),--version-code $(version-code),) \
		--timeout $(if $(timeout),$(timeout),600) \
		--interval $(if $(interval),$(interval),15)

## Синхронизировать store listing из каталога метаданных
## Использование: make play-listing-sync dir=tools/play-publish/metadata [replace-images=1]
play-listing-sync:
	GOOGLE_PLAY_KEY_FILE=$(PLAY_PUBLISH_KEY_FILE) $(PLAY_PUBLISH) listing-sync \
		--dir $(dir) \
		$(if $(replace-images),--replace-images,)

## Заменить состав тестеров трека (например, closed testing)
## Использование: make play-testers-sync track=closed file=testers.txt
play-testers-sync:
	GOOGLE_PLAY_KEY_FILE=$(PLAY_PUBLISH_KEY_FILE) $(PLAY_PUBLISH) testers-sync \
		--track $(if $(track),$(track),closed) \
		--file $(file)
