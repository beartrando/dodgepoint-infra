import { PlayClient } from '../play-client.js';
import { runCommand } from './common.js';

/**
 * Статус приложения в Play Console: треки и релизы, загруженные bundle,
 * наличие store listing по языкам.
 */
export async function status(client: PlayClient): Promise<number> {
  return runCommand(client, async () => {
    console.log(`📦 Package: ${client.packageName}\n`);

    const tracks = await client.listTracks();
    console.log('Треки:');
    const activeTracks = tracks.filter((t) => (t.releases ?? []).length > 0);
    if (activeTracks.length === 0) {
      console.log('  (релизов пока нет — нужен первый релиз через консоль)');
    }
    for (const track of tracks) {
      const releases = track.releases ?? [];
      if (releases.length === 0) {
        console.log(`  ${track.track}: (пусто)`);
        continue;
      }
      for (const release of releases) {
        const codes = (release.versionCodes ?? []).join(', ') || '—';
        const fraction =
          release.userFraction != null ? `, rollout=${release.userFraction}` : '';
        console.log(
          `  ${track.track}: ${release.name ?? '(без имени)'} [v${codes}] ` +
            `status=${release.status ?? '?'}${fraction}`,
        );
      }
    }

    console.log('\nBundle-ы:');
    const bundles = await client.listBundles();
    if (bundles.length === 0) {
      console.log('  (нет загруженных AAB)');
    }
    for (const bundle of bundles) {
      console.log(`  versionCode=${bundle.versionCode}`);
    }

    console.log('\nStore listing:');
    const listings = await client.listListings();
    if (listings.length === 0) {
      console.log('  (listing не заполнен)');
    }
    for (const listing of listings) {
      const fields = [
        listing.title ? 'title' : null,
        listing.shortDescription ? 'short' : null,
        listing.fullDescription ? 'full' : null,
      ].filter(Boolean);
      console.log(`  ${listing.language}: ${fields.join(', ') || '(пусто)'}`);
    }

    return 0;
  });
}
