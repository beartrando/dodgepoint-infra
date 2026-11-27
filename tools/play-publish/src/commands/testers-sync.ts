import * as fs from 'node:fs';

import { PlayClient } from '../play-client.js';
import { runCommand } from './common.js';

export interface TestersSyncOptions {
  track: string;
  file: string;
}

/** Читает список email (по одному на строку, # — комментарий). */
export function readEmails(file: string): string[] {
  const emails = fs
    .readFileSync(file, 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const invalid = emails.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (invalid.length > 0) {
    throw new Error(`Некорректные email в ${file}: ${invalid.join(', ')}`);
  }
  return [...new Set(emails)];
}

/**
 * Синхронизирует состав тестеров трека (например, closed testing — 12 тестеров
 * для требования 14 дней). Список заменяется целиком.
 */
export async function testersSync(
  client: PlayClient,
  options: TestersSyncOptions,
): Promise<number> {
  return runCommand(client, async () => {
    const emails = readEmails(options.file);
    if (emails.length === 0) {
      throw new Error(`В ${options.file} нет email`);
    }

    console.log(`👥 Трек "${options.track}": ${emails.length} тестеров`);
    for (const email of emails) {
      console.log(`   ${email}`);
    }

    await client.withEdit(async (editId) => {
      await client.updateTesters(editId, { track: options.track, emails });
    });

    console.log('\n✅ Тестеры обновлены');
    return 0;
  });
}
