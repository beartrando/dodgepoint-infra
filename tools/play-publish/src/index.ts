#!/usr/bin/env node
import { parseArgs } from 'node:util';

import { loadConfig } from './config.js';
import { PlayClient } from './play-client.js';
import { listingSync } from './commands/listing-sync.js';
import { releaseWait } from './commands/release-wait.js';
import { status } from './commands/status.js';
import { testersSync } from './commands/testers-sync.js';

const HELP = `play-publish — CLI Google Play Developer API для dodgepoint

Команды:
  status
      Статус приложения: треки/релизы, bundle-ы, store listing.

  release-wait --track <трек> [--version-code N] [--timeout 600] [--interval 15]
      Ждёт, пока релиз будет принят Play (status=completed|inProgress).
      exit 0 — принят; exit 1 — halted/таймаут/ошибка.

  listing-sync --dir <каталог> [--replace-images]
      Синхронизирует store listing (тексты + картинки) из каталога метаданных.
      Структура: <dir>/<lang>/{title,short_description,full_description}.txt,
                 <dir>/<lang>/images/{icon,featureGraphic,phoneScreenshots,...}/
      --replace-images — сначала удалить все картинки типа и загрузить заново.

  testers-sync --track <трек> --file <файл>
      Заменяет список тестеров трека (email по одному на строку).
      Например, closed testing: --track closed --file testers.txt

Окружение:
  GOOGLE_PLAY_SERVICE_ACCOUNT  JSON-содержимое ключа service account (CI secret)
  GOOGLE_PLAY_KEY_FILE         путь к JSON-ключу (локально)
  PLAY_PACKAGE_NAME            package name (по умолчанию org.beartrando.dodgepoint)

Примеры:
  GOOGLE_PLAY_KEY_FILE=../secret/keys/googlePlay/google-play-key.json \\
    node dist/index.js status
`;

function fail(message: string): never {
  console.error(`❌ ${message}\n`);
  console.error(HELP);
  process.exit(2);
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      track: { type: 'string' },
      'version-code': { type: 'string' },
      timeout: { type: 'string', default: '600' },
      interval: { type: 'string', default: '15' },
      dir: { type: 'string' },
      file: { type: 'string' },
      'replace-images': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  const command = positionals[0];

  if (values.help || !command) {
    console.log(HELP);
    return values.help ? 0 : 2;
  }

  const client = new PlayClient(loadConfig());

  switch (command) {
    case 'status':
      return status(client);

    case 'release-wait': {
      if (!values.track) fail('release-wait: нужен --track');
      const versionCode = values['version-code']
        ? Number(values['version-code'])
        : undefined;
      if (versionCode != null && !Number.isInteger(versionCode)) {
        fail(`release-wait: --version-code должен быть числом, получено "${values['version-code']}"`);
      }
      return releaseWait(client, {
        track: values.track,
        versionCode,
        timeout: Number(values.timeout),
        interval: Number(values.interval),
      });
    }

    case 'listing-sync': {
      if (!values.dir) fail('listing-sync: нужен --dir');
      return listingSync(client, {
        dir: values.dir,
        replaceImages: values['replace-images'] ?? false,
      });
    }

    case 'testers-sync': {
      if (!values.track) fail('testers-sync: нужен --track');
      if (!values.file) fail('testers-sync: нужен --file');
      return testersSync(client, { track: values.track, file: values.file });
    }

    default:
      fail(`Неизвестная команда: ${command}`);
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error('❌', error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
