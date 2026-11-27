# play-publish — CLI Google Play Developer API

Автоматизация публикации dodgepoint в Google Play: статус приложения, ожидание
принятия релиза (verify для CD), синхронизация store listing, состав тестеров
closed testing.

Работает через Google Play Developer API v3 (`androidpublisher`) от имени service
account. **API не умеет создавать приложение в Play Console** — это ручной шаг,
см. `services/front/docs/google-play-setup.md`.

## Установка

```bash
# из корня монорепо
pnpm --filter @tools/play-publish build   # или: make play-build
```

## Окружение

| переменная | назначение |
|---|---|
| `GOOGLE_PLAY_SERVICE_ACCOUNT` | JSON-содержимое ключа service account (CI secret) |
| `GOOGLE_PLAY_KEY_FILE` | путь к JSON-ключу (локальная разработка) |
| `PLAY_PACKAGE_NAME` | package name, по умолчанию `org.beartrando.dodgepoint` |

Локальный ключ: `../secret/keys/googlePlay/google-play-key.json` (секреты
раскатывает `secret/set_secrets_for_front_services.pl`).

Service account должен быть приглашён в Play Console → Users and permissions
с правами **Release manager**.

## Команды

```bash
node dist/index.js status
# треки и релизы, загруженные AAB, наличие listing по языкам

node dist/index.js release-wait --track internal [--version-code N] \
  [--timeout 600] [--interval 15]
# ждёт, пока релиз будет принят Play (completed|inProgress).
# exit 0 — принят; exit 1 — halted / таймаут / ошибка. Для CI-верификации.

node dist/index.js listing-sync --dir <каталог> [--replace-images]
# тексты + картинки store listing (см. структуру ниже)

node dist/index.js testers-sync --track closed --file testers.txt
# заменяет список тестеров трека (email по одному на строку, # — комментарий)
```

make-обёртки (из корня монорепо): `make play-status`, `make play-release-wait
track=internal`, `make play-listing-sync dir=metadata`, `make play-testers-sync
file=testers.txt`.

## Структура каталога метаданных (listing-sync)

```
metadata/
├── en-US/
│   ├── title.txt                # ≤ 50 символов
│   ├── short_description.txt    # ≤ 80
│   ├── full_description.txt     # ≤ 4000
│   └── images/
│       ├── icon.png             # 512×512
│       ├── featureGraphic.png   # 1024×500
│       └── phoneScreenshots/    # 16:9 или 9:16, ≥ 2 шт.
│           ├── 1.png
│           └── 2.png
└── ru-RU/...
```

Типы картинок: `icon`, `featureGraphic`, `phoneScreenshots`,
`tabletScreenshots`, `tvScreenshots`, `wearScreenshots`. Тексты merge'ятся поверх
текущего listing'а; `--replace-images` сначала удаляет все картинки типа
(осторожно: Play требует обязательные ассеты).

## Как это вписывается в CD

- Загрузка AAB в CI — GitHub Action `r0adkll/upload-google-play`
  (`services/front/.github/workflows/deploy.yml`);
- верификация после загрузки — `release-wait` (job падает, если Play отклонил
  релиз);
- listing/testers — вручную или через `listing-sync` / `testers-sync`.
