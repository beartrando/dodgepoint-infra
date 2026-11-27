import * as fs from 'node:fs';

export const DEFAULT_PACKAGE_NAME = 'org.beartrando.dodgepoint';

export interface PlayConfig {
  packageName: string;
  /** JSON-содержимое ключа service account (из env GOOGLE_PLAY_SERVICE_ACCOUNT) */
  keyJson?: string;
  /** Путь к файлу ключа service account (из env GOOGLE_PLAY_KEY_FILE) */
  keyFile?: string;
}

/**
 * Конфигурация берётся из окружения:
 * - GOOGLE_PLAY_SERVICE_ACCOUNT — содержимое JSON-ключа service account (CI secret);
 * - GOOGLE_PLAY_KEY_FILE        — путь к JSON-ключу (локальная разработка);
 * - PLAY_PACKAGE_NAME           — package name приложения (по умолчанию org.beartrando.dodgepoint).
 */
export function loadConfig(): PlayConfig {
  const keyJson = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT;
  const keyFile = process.env.GOOGLE_PLAY_KEY_FILE;

  if (!keyJson && !keyFile) {
    throw new Error(
      'Не задан доступ к Google Play: установите GOOGLE_PLAY_SERVICE_ACCOUNT ' +
        '(JSON-содержимое ключа) или GOOGLE_PLAY_KEY_FILE (путь к JSON-файлу)',
    );
  }

  if (keyFile && !fs.existsSync(keyFile)) {
    throw new Error(`Файл ключа service account не найден: ${keyFile}`);
  }

  if (keyJson) {
    try {
      JSON.parse(keyJson);
    } catch {
      throw new Error('GOOGLE_PLAY_SERVICE_ACCOUNT не является валидным JSON');
    }
  }

  return {
    packageName: process.env.PLAY_PACKAGE_NAME ?? DEFAULT_PACKAGE_NAME,
    keyJson,
    keyFile,
  };
}
