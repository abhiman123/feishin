import type { ImageRequest, Song } from '/@/shared/types/domain-types';

import { createStore, delMany, get, setMany } from 'idb-keyval';

export const isAndroidBuild = import.meta.env.VITE_FEISHIN_ANDROID === 'true';

type Metadata = { cover?: Blob; song: Song };
const covers = new Map<string, string>();
const audio = new Map<string, string>();
const store = isAndroidBuild ? createStore('feishin-downloads', 'files') : undefined;
const fileId = (server: string, id: string) => JSON.stringify([server, id]);

function coverUrl(key: string, cover?: Blob) {
    if (!cover) return null;
    if (!covers.has(key)) covers.set(key, URL.createObjectURL(cover));
    return covers.get(key)!;
}

async function download(url: string, image?: ImageRequest) {
    const result = await fetch(url, {
        cache: 'no-store',
        credentials: image?.credentials,
        headers: image?.headers,
    });
    if (result.status !== 200) throw new Error('Download failed');
    const blob = await result.blob();
    if (
        !blob.size ||
        !(
            image
                ? /^image\/(png|jpeg|webp|gif|avif)/i
                : /^(audio\/|application\/(ogg|octet-stream|flac)|video\/mp4)/i
        ).test(blob.type)
    )
        throw new Error('Invalid download');
    return blob;
}

function release(urls: Map<string, string>, key: string) {
    const url = urls.get(key);
    if (url) URL.revokeObjectURL(url);
    urls.delete(key);
}

export const androidStorage = {
    async getCoverUrl(server: string, id: string) {
        const key = fileId(server, id);
        return coverUrl(key, (await get<Metadata>([server, id], store))?.cover);
    },
    async getUrl(server: string, id: string, native = false) {
        if (native) return;
        const key = fileId(server, id);
        const cached = audio.get(key);
        if (cached) {
            audio.delete(key);
            audio.set(key, cached);
            return cached;
        }
        const blob = await get<Blob>([server, 1, id], store);
        if (!blob) return;
        if (audio.size >= 8) release(audio, audio.keys().next().value!);
        if (!audio.has(key)) audio.set(key, URL.createObjectURL(blob));
        return audio.get(key);
    },
    async list(server: string): Promise<Song[]> {
        // The audio keys have three parts. Read just this server's metadata.
        const records = await store!<Metadata[]>(
            'readonly',
            (db) =>
                new Promise((resolve, reject) => {
                    const req = db.getAll(IDBKeyRange.bound([server, ''], [server, []]));
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                }),
        );
        return records.map(({ cover, song }) => ({
            ...song,
            imageUrl: coverUrl(fileId(server, song.id), cover),
        }));
    },
    async remove(server: string, id: string) {
        await delMany(
            [
                [server, id],
                [server, 1, id],
            ],
            store,
        );
        const key = fileId(server, id);
        release(audio, key);
        release(covers, key);
    },
    async save(song: Song, url: string, image?: ImageRequest) {
        const server = song._serverId;
        const key = [server, song.id];
        const existing = await get<Metadata>(key, store);
        const cover =
            existing?.cover ??
            (image ? await download(image.url, image).catch(() => undefined) : undefined);
        if (existing) {
            const saved = {
                ...existing.song,
                offlineLyrics: existing.song.offlineLyrics ?? song.offlineLyrics,
            };
            await setMany([[key, { cover, song: saved }]], store);
            return;
        }
        const blob = await download(url);
        const saved = {
            ...song,
            downloadedAt: Date.now(),
            imageUrl: null,
            path: null,
            size: blob.size,
        };
        await setMany(
            [
                [[server, 1, song.id], blob],
                [key, { cover, song: saved }],
            ],
            store,
        );
    },
};
