import * as fs from 'node:fs';
import * as path from 'node:path';

import { PlayClient, PlayApiError } from '../play-client.js';
import { runCommand } from './common.js';

export interface ListingSyncOptions {
  dir: string;
  replaceImages: boolean;
}

/** Текстовые поля, которые читаются из <lang>/*.txt (лимиты Play Console). */
const TEXT_FIELDS: Record<string, { file: string; limit: number; label: string }> = {
  title: { file: 'title.txt', limit: 50, label: 'title' },
  shortDescription: { file: 'short_description.txt', limit: 80, label: 'short_description' },
  fullDescription: { file: 'full_description.txt', limit: 4000, label: 'full_description' },
};

/**
 * Структура каталога метаданных:
 *
 *   metadata/
 *   ├── en-US/
 *   │   ├── title.txt
 *   │   ├── short_description.txt
 *   │   ├── full_description.txt
 *   │   └── images/
 *   │       ├── icon.png                 (512×512)
 *   │       ├── featureGraphic.png       (1024×500)
 *   │       └── phoneScreenshots/1.png
 *   └── ru-RU/...
 *
 * Подкаталоги images/ — типы изображений Play API
 * (icon, featureGraphic, phoneScreenshots, tabletScreenshots, tvScreenshots, wearScreenshots).
 */
function readLanguageDir(langDir: string): {
  texts: Record<string, string>;
  images: Array<{ type: string; files: string[] }>;
} {
  const texts: Record<string, string> = {};
  for (const [field, spec] of Object.entries(TEXT_FIELDS)) {
    const filePath = path.join(langDir, spec.file);
    if (!fs.existsSync(filePath)) {
      continue;
    }
    const value = fs.readFileSync(filePath, 'utf-8').trim();
    if (!value) {
      continue;
    }
    if (value.length > spec.limit) {
      console.warn(
        `⚠️  ${filePath}: ${value.length} символов (лимит ${spec.limit}) — ` +
          'Play API может отклонить',
      );
    }
    texts[field] = value;
  }

  const imagesDir = path.join(langDir, 'images');
  const images: Array<{ type: string; files: string[] }> = [];
  if (fs.existsSync(imagesDir)) {
    for (const type of fs.readdirSync(imagesDir).sort()) {
      const typeDir = path.join(imagesDir, type);
      if (!fs.statSync(typeDir).isDirectory()) {
        continue;
      }
      const files = fs
        .readdirSync(typeDir)
        .filter((f) => /\.(png|jpe?g)$/i.test(f))
        .sort()
        .map((f) => path.join(typeDir, f));
      if (files.length > 0) {
        images.push({ type, files });
      }
    }
  }

  return { texts, images };
}

/**
 * Синхронизирует store listing из каталога метаданных:
 * тексты (merge с текущим listing'ом) + изображения.
 */
export async function listingSync(
  client: PlayClient,
  options: ListingSyncOptions,
): Promise<number> {
  return runCommand(client, async () => {
    if (!fs.existsSync(options.dir)) {
      throw new Error(`Каталог метаданных не найден: ${options.dir}`);
    }

    const languages = fs
      .readdirSync(options.dir)
      .filter((name) => /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(name))
      .filter((name) => fs.statSync(path.join(options.dir, name)).isDirectory())
      .sort();

    if (languages.length === 0) {
      throw new Error(
        `В ${options.dir} нет каталогов языков (ожидается, например en-US, ru-RU)`,
      );
    }

    const plans = languages.map((lang) => ({
      lang,
      ...readLanguageDir(path.join(options.dir, lang)),
    }));

    for (const plan of plans) {
      const what = [
        Object.keys(plan.texts).join('+') || 'без текстов',
        plan.images.map((i) => `${i.type}×${i.files.length}`).join(', ') || 'без картинок',
      ].join(', ');
      console.log(`🌐 ${plan.lang}: ${what}`);
    }

    // Один edit на всю синхронизацию
    const editId = await client.insertEdit();
    try {
      for (const plan of plans) {
        // Тексты: merge поверх текущего listing'а (PUT перезаписывает целиком)
        if (Object.keys(plan.texts).length > 0) {
          const existing = await client.getListing(editId, plan.lang);
          if (existing) {
            await client.updateListing(editId, {
              ...existing,
              language: plan.lang,
              ...plan.texts,
            });
          } else {
            await client.updateListing(editId, { language: plan.lang, ...plan.texts });
          }
          console.log(`   ${plan.lang}: тексты обновлены`);
        }

        for (const { type, files } of plan.images) {
          if (options.replaceImages) {
            try {
              await client.deleteAllImages(editId, plan.lang, type);
            } catch (error) {
              if (!(error instanceof PlayApiError && error.isNotFound)) {
                throw error;
              }
            }
          }
          for (const file of files) {
            await client.uploadImage(editId, plan.lang, type, file);
            console.log(`   ${plan.lang}/${type}: ${path.basename(file)} → ok`);
          }
        }
      }

      await client.commitEdit(editId);
      console.log('\n✅ Listing синхронизирован');
      return 0;
    } catch (error) {
      try {
        await client.deleteEdit(editId);
      } catch {
        // best effort
      }
      throw error;
    }
  });
}
