import { PlayClient, TrackRelease } from '../play-client.js';
import { runCommand } from './common.js';

export interface ReleaseWaitOptions {
  track: string;
  versionCode?: number;
  /** Секунд до таймаута (по умолчанию 600). */
  timeout: number;
  /** Секунды между опросами (по умолчанию 15). */
  interval: number;
}

const ACCEPTED = new Set(['completed', 'inProgress']);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Находит релиз на треке: по versionCode, либо первый (самый свежий). */
export function findRelease(
  releases: TrackRelease[],
  versionCode?: number,
): TrackRelease | undefined {
  if (versionCode != null) {
    return releases.find((r) => (r.versionCodes ?? []).map(Number).includes(versionCode));
  }
  return releases[0];
}

/**
 * Ожидает, пока релиз на треке не будет принят Google Play
 * (status completed или inProgress = staged rollout пошёл).
 * status=halted — немедленный выход с ошибкой; draft — продолжаем ждать.
 */
export async function releaseWait(
  client: PlayClient,
  options: ReleaseWaitOptions,
): Promise<number> {
  return runCommand(client, async () => {
    const { track, versionCode, timeout, interval } = options;
    const target =
      versionCode != null ? `v${versionCode} на треке "${track}"` : `релиз на треке "${track}"`;
    console.log(`⏳ Ожидание: ${target} (таймаут ${timeout}с, опрос каждые ${interval}с)`);

    const deadline = Date.now() + timeout * 1000;
    let attempt = 0;

    while (Date.now() < deadline) {
      attempt += 1;
      let release: TrackRelease | undefined;

      // Свежий read-only edit на каждый опрос: не держим edit открытым
      const editId = await client.insertEdit();
      try {
        const trackRes = await client.getTrack(editId, track);
        release = findRelease(trackRes.releases ?? [], versionCode);
      } finally {
        try {
          await client.deleteEdit(editId);
        } catch {
          // best effort
        }
      }

      if (release) {
        const codes = (release.versionCodes ?? []).join(',');
        const fraction =
          release.userFraction != null ? `, rollout=${release.userFraction}` : '';

        if (release.status === 'halted') {
          console.error(
            `❌ Релиз [${codes}] на треке "${track}" остановлен (halted)${fraction} — ` +
              'проверьте Play Console (отклонение/ошибки валидации).',
          );
          return 1;
        }

        if (release.status && ACCEPTED.has(release.status)) {
          console.log(
            `✅ Релиз принят: [${codes}] status=${release.status}${fraction} (опросов: ${attempt})`,
          );
          return 0;
        }

        console.log(`   попытка ${attempt}: status=${release.status ?? '?'}${fraction}`);
      } else {
        console.log(
          `   попытка ${attempt}: релиз${versionCode != null ? ` v${versionCode}` : ''} ` +
            `на треке "${track}" ещё не виден`,
        );
      }

      await sleep(interval * 1000);
    }

    console.error(
      `❌ Таймаут ${timeout}с: ${target} так и не появился/не принят. ` +
        'Проверьте Play Console и статус загрузки в CI-логе.',
    );
    return 1;
  });
}
