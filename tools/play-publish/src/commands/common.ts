import { PlayApiError, PlayClient } from '../play-client.js';

/** Дружелюбная подсказка для 404 «Package not found». */
export function notFoundHint(packageName: string): string {
  return [
    `Приложение "${packageName}" не найдено в Play Console (или service account не выдан доступ).`,
    'Для нового приложения:',
    '  1. создайте приложение в Play Console вручную (см. services/front/docs/google-play-setup.md);',
    '  2. пригласите service account в Users and permissions с правами Release manager;',
    '  3. загрузите первый релиз вручную через консоль (internal testing) — API не создаёт приложения.',
  ].join('\n');
}

/** Обработка ошибок CLI: понятное сообщение + код выхода. */
export function handleError(error: unknown, packageName: string): number {
  if (
    error instanceof PlayApiError &&
    error.isNotFound &&
    error.detail.includes('Package not found')
  ) {
    console.error(`❌ ${notFoundHint(packageName)}`);
    return 1;
  }
  if (error instanceof Error) {
    console.error(`❌ ${error.message}`);
    return 1;
  }
  console.error('❌ Неизвестная ошибка', error);
  return 1;
}

export async function runCommand(
  client: PlayClient,
  fn: () => Promise<number>,
): Promise<number> {
  try {
    return await fn();
  } catch (error) {
    return handleError(error, client.packageName);
  }
}
