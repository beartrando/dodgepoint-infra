import { GoogleAuth } from 'google-auth-library';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { PlayConfig } from './config.js';

const BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const SCOPES = ['https://www.googleapis.com/auth/androidpublisher'];

/** Ошибка ответа Play Developer API. */
export class PlayApiError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly detail: string,
    readonly endpoint: string,
  ) {
    super(`Play API ${httpStatus} на ${endpoint}: ${detail}`);
    this.name = 'PlayApiError';
  }

  get isNotFound(): boolean {
    return this.httpStatus === 404;
  }
}

export interface TrackRelease {
  status?: string | null;
  name?: string | null;
  versionCodes?: string[] | null;
  userFraction?: number | null;
}

export interface Track {
  track?: string | null;
  releases?: TrackRelease[] | null;
}

export interface Listing {
  language?: string | null;
  title?: string | null;
  shortDescription?: string | null;
  fullDescription?: string | null;
}

export interface Bundle {
  versionCode?: number | null;
}

export interface Testers {
  track?: string | null;
  emails?: string[] | null;
}

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/**
 * Тонкий REST-клиент Google Play Developer API v3 (androidpublisher).
 * Использует google-auth-library для OAuth service account и глобальный fetch (Node >= 18).
 */
export class PlayClient {
  private readonly auth: GoogleAuth;

  constructor(private readonly config: PlayConfig) {
    this.auth = new GoogleAuth({
      scopes: SCOPES,
      ...(config.keyJson
        ? { credentials: JSON.parse(config.keyJson) as Record<string, unknown> }
        : { keyFile: config.keyFile }),
    });
  }

  get packageName(): string {
    return this.config.packageName;
  }

  private async request<T>(
    method: string,
    endpoint: string,
    body?: unknown,
    query?: Record<string, string>,
    rawBody?: { data: Buffer; contentType: string },
  ): Promise<T> {
    const url = new URL(`${BASE}/${endpoint}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      url.searchParams.set(key, value);
    }

    const client = await this.auth.getClient();
    const headers = await client.getRequestHeaders();

    const finalHeaders: Record<string, string> = {
      ...(headers as Record<string, string>),
    };

    let payload: BodyInit | undefined;
    if (rawBody) {
      payload = rawBody.data as unknown as BodyInit;
      finalHeaders['Content-Type'] = rawBody.contentType;
    } else if (body !== undefined) {
      payload = JSON.stringify(body);
      finalHeaders['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, {
      method,
      headers: finalHeaders,
      body: payload,
    });

    const text = await res.text();
    if (!res.ok) {
      throw new PlayApiError(res.status, text || res.statusText, `${method} ${endpoint}`);
    }

    return (text ? JSON.parse(text) : {}) as T;
  }

  // ---------- edits ----------

  /** Создаёт временный edit. 404 = приложение не найдено или нет доступа у SA. */
  async insertEdit(): Promise<string> {
    const edit = await this.request<{ id?: string }>(
      'POST',
      `applications/${this.packageName}/edits`,
      {},
    );
    if (!edit.id) {
      throw new Error('Play API вернул edit без id');
    }
    return edit.id;
  }

  async commitEdit(editId: string): Promise<void> {
    await this.request('POST', `applications/${this.packageName}/edits/${editId}:commit`);
  }

  async deleteEdit(editId: string): Promise<void> {
    await this.request('DELETE', `applications/${this.packageName}/edits/${editId}`);
  }

  /**
   * Выполняет операцию в контексте edit: insert → fn → commit.
   * При ошибке edit удаляется (best effort), ошибка пробрасывается дальше.
   */
  async withEdit<T>(fn: (editId: string) => Promise<T>): Promise<T> {
    const editId = await this.insertEdit();
    try {
      const result = await fn(editId);
      await this.commitEdit(editId);
      return result;
    } catch (error) {
      try {
        await this.deleteEdit(editId);
      } catch {
        // edit уже протух/удалён — не маскируем первоначальную ошибку
      }
      throw error;
    }
  }

  /** Read-only операция в контексте edit (edit удаляется, ничего не коммитится). */
  private async withReadOnlyEdit<T>(fn: (editId: string) => Promise<T>): Promise<T> {
    const editId = await this.insertEdit();
    try {
      return await fn(editId);
    } finally {
      try {
        await this.deleteEdit(editId);
      } catch {
        // best effort
      }
    }
  }

  // ---------- tracks / releases ----------

  async listTracks(): Promise<Track[]> {
    return this.withReadOnlyEdit(async (editId) => {
      const res = await this.request<{ tracks?: Track[] }>(
        'GET',
        `applications/${this.packageName}/edits/${editId}/tracks`,
      );
      return res.tracks ?? [];
    });
  }

  async getTrack(editId: string, track: string): Promise<Track> {
    return this.request<Track>(
      'GET',
      `applications/${this.packageName}/edits/${editId}/tracks/${track}`,
    );
  }

  async listBundles(): Promise<Bundle[]> {
    return this.withReadOnlyEdit(async (editId) => {
      const res = await this.request<{ bundles?: Bundle[] }>(
        'GET',
        `applications/${this.packageName}/edits/${editId}/bundles`,
      );
      return res.bundles ?? [];
    });
  }

  // ---------- listings ----------

  async listListings(): Promise<Listing[]> {
    return this.withReadOnlyEdit(async (editId) => {
      const res = await this.request<{ listings?: Listing[] }>(
        'GET',
        `applications/${this.packageName}/edits/${editId}/listings`,
      );
      return res.listings ?? [];
    });
  }

  async getListing(editId: string, language: string): Promise<Listing | undefined> {
    try {
      return await this.request<Listing>(
        'GET',
        `applications/${this.packageName}/edits/${editId}/listings/${language}`,
      );
    } catch (error) {
      if (error instanceof PlayApiError && error.isNotFound) {
        return undefined;
      }
      throw error;
    }
  }

  async updateListing(editId: string, listing: Listing): Promise<void> {
    const language = listing.language;
    if (!language) {
      throw new Error('updateListing: не задан language');
    }
    await this.request(
      'PUT',
      `applications/${this.packageName}/edits/${editId}/listings/${language}`,
      listing,
    );
  }

  // ---------- images ----------

  /** Простая media-загрузка изображения в edit. */
  async uploadImage(
    editId: string,
    language: string,
    imageType: string,
    filePath: string,
  ): Promise<void> {
    const data = fs.readFileSync(filePath);
    const contentType =
      CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    await this.request(
      'POST',
      `applications/${this.packageName}/edits/${editId}/listings/${language}/${imageType}`,
      undefined,
      { uploadType: 'media' },
      { data, contentType },
    );
  }

  async deleteAllImages(editId: string, language: string, imageType: string): Promise<void> {
    await this.request(
      'DELETE',
      `applications/${this.packageName}/edits/${editId}/listings/${language}/${imageType}`,
    );
  }

  // ---------- testers ----------

  async updateTesters(editId: string, testers: Testers): Promise<void> {
    const track = testers.track;
    if (!track) {
      throw new Error('updateTesters: не задан track');
    }
    await this.request(
      'PUT',
      `applications/${this.packageName}/edits/${editId}/testers/${track}`,
      testers,
    );
  }
}
