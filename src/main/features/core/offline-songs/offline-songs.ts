import type { ImageRequest, Song } from '/@/shared/types/domain-types';

import { app, ipcMain, net, protocol } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import log from '/@/main/logger';

export const OFFLINE_SONG_SCHEME = 'feishin-audio';

const digest = (id: string) => {
    if (typeof id !== 'string' || !id || id.length > 1024) {
        throw new Error('Invalid offline song identifier');
    }
    return createHash('sha256').update(id).digest('hex');
};

const playbackToken = randomUUID();
const coverUrl = (serverId: string, songId: string) =>
    `${OFFLINE_SONG_SCHEME}://local/${playbackToken}/${digest(serverId)}/${digest(songId)}/cover`;
const pending = new Map<string, Promise<void>>();

const updateDownload = (folder: string, update: () => Promise<void>) => {
    const previous = pending.get(folder);
    const operation = (previous ? previous.catch(() => {}) : Promise.resolve())
        .then(update)
        .finally(() => {
            if (pending.get(folder) === operation) pending.delete(folder);
        });
    pending.set(folder, operation);
    return operation;
};
const cacheRoot = () => join(app.getPath('userData'), 'offline-songs');
const serverFolder = (serverId: string) => join(cacheRoot(), digest(serverId));
const songFolder = (serverId: string, songId: string) =>
    join(serverFolder(serverId), digest(songId));
const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

const audioName = (song: Song) =>
    typeof song.container === 'string' && /^[a-z0-9]{1,10}$/i.test(song.container)
        ? `audio.${song.container.toLowerCase()}`
        : 'audio';

const readDownload = async (folder: string) => {
    try {
        const { contentType, coverType, song } = JSON.parse(
            await readFile(join(folder, 'song.json'), 'utf8'),
        ) as {
            contentType: string;
            coverType?: string;
            song: Song;
        };
        const name = audioName(song);
        const file = join(folder, name);
        const info = await stat(file);
        if (info.isFile() && info.size > 0) {
            song.downloadedAt ??= info.mtimeMs;
            song.size = info.size;
            return { contentType, coverType, file, name, size: info.size, song };
        }
    } catch (error) {
        if (!isMissing(error)) throw error;
    }
    return undefined;
};

const saveCover = async (folder: string, { headers, url }: ImageRequest) => {
    try {
        if (!['http:', 'https:'].includes(new URL(url).protocol)) return;
        const response = await net.fetch(url, {
            cache: 'no-store',
            headers,
            signal: AbortSignal.timeout(15000),
        });
        const type = response.headers.get('content-type')?.split(';')[0].toLowerCase();
        if (!response.ok || !type || !/^image\/(jpeg|png|webp|avif)$/.test(type)) {
            await response.body?.cancel();
            return;
        }
        const bytes = await response.arrayBuffer();
        if (!bytes.byteLength) return;
        await writeFile(join(folder, 'cover'), new Uint8Array(bytes));
        return type;
    } catch {
        log.warn('Could not download offline album cover');
        return;
    }
};

const downloadSong = async (
    song: Song,
    url: string,
    folder: string,
    coverRequest?: ImageRequest,
) => {
    const source = new URL(url);
    if (source.protocol !== 'http:' && source.protocol !== 'https:') {
        throw new Error('Invalid offline download URL');
    }

    // Keep unfinished downloads out of the library, including after an app restart.
    const partial = `${folder}.partial`;
    try {
        const existing = await readDownload(folder);
        if (existing) {
            const { contentType, song: saved } = existing;
            const coverType =
                existing.coverType ?? (coverRequest && (await saveCover(folder, coverRequest)));
            if (coverType !== existing.coverType || (song.offlineLyrics && !saved.offlineLyrics)) {
                saved.offlineLyrics ??= song.offlineLyrics;
                const metadata = join(folder, 'song.json');
                await writeFile(
                    metadata + '.tmp',
                    JSON.stringify({ contentType, coverType, song: saved }),
                );
                await rename(metadata + '.tmp', metadata);
            }
            return;
        }

        await rm(partial, { force: true, recursive: true });
        await rm(folder, { force: true, recursive: true });
        await mkdir(partial, { recursive: true });

        const response = await net.fetch(source.href, {
            cache: 'no-store',
            signal: AbortSignal.timeout(30 * 60 * 1000),
        });
        const contentType = response.headers.get('content-type')?.split(';')[0].toLowerCase();
        if (
            response.status !== 200 ||
            !response.body ||
            (contentType &&
                !contentType.startsWith('audio/') &&
                ![
                    'application/octet-stream',
                    'application/ogg',
                    'binary/octet-stream',
                    'video/mp4',
                ].includes(contentType))
        ) {
            await response.body?.cancel();
            throw new Error(`Unexpected audio download response (HTTP ${response.status})`);
        }

        const file = join(partial, audioName(song));
        await pipeline(
            Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
            createWriteStream(file),
        );
        const { size } = await stat(file);
        if (size === 0) throw new Error('Empty audio download');

        // Artwork URLs can contain server credentials.
        await writeFile(
            join(partial, 'song.json'),
            JSON.stringify({
                contentType: contentType ?? 'application/octet-stream',
                coverType: coverRequest ? await saveCover(partial, coverRequest) : undefined,
                song: { ...song, downloadedAt: Date.now(), imageUrl: null, path: null, size },
            }),
        );
        await rename(partial, folder);
    } catch (error) {
        // Network errors can include the credential-bearing download URL.
        log.warn('Offline song download failed', {
            code: (error as NodeJS.ErrnoException).code,
            serverId: song._serverId,
            songId: song.id,
        });
        throw new Error('Offline song download failed');
    } finally {
        await rm(partial, { force: true, recursive: true });
    }
};

const getByteRange = (range: string, size: number) => {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
    if (!match || (!match[1] && !match[2])) return undefined;

    const [, first, last] = match;
    const start = first ? Number(first) : Math.max(0, size - Number(last));
    const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
    return start <= end ? { end, start } : undefined;
};

export const registerOfflineSongs = () => {
    ipcMain.handle(
        'offline-song-save',
        (_event, song: Song, url: string, coverRequest?: ImageRequest) => {
            const folder = songFolder(song._serverId, song.id);
            return updateDownload(folder, () => downloadSong(song, url, folder, coverRequest));
        },
    );

    ipcMain.handle('offline-song-list', async (_event, serverId: string): Promise<Song[]> => {
        const folder = serverFolder(serverId);
        const entries = await readdir(folder).catch((error: unknown) => {
            if (isMissing(error)) return [];
            throw error;
        });
        const songs: Song[] = [];
        for (const entry of entries) {
            if (!/^[a-f0-9]{64}$/.test(entry)) continue;
            const download = await readDownload(join(folder, entry));
            if (!download) continue;
            if (download.coverType) {
                download.song.imageUrl = coverUrl(serverId, download.song.id);
            }
            songs.push(download.song);
        }
        return songs;
    });

    ipcMain.handle('offline-song-cover', async (_event, serverId: string, songId: string) => {
        const download = await readDownload(songFolder(serverId, songId));
        return download?.coverType ? coverUrl(serverId, songId) : null;
    });

    ipcMain.handle('offline-song-remove', (_event, serverId: string, songId: string) => {
        const folder = songFolder(serverId, songId);
        return updateDownload(folder, () => rm(folder, { force: true, recursive: true }));
    });

    ipcMain.handle(
        'offline-song-url',
        async (_event, serverId: string, songId: string, native: boolean) => {
            const download = await readDownload(songFolder(serverId, songId));
            if (!download) return undefined;
            if (native) return download.file;

            const mediaPath = [playbackToken, digest(serverId), digest(songId), download.name];
            return `${OFFLINE_SONG_SCHEME}://local/${mediaPath.join('/')}`;
        },
    );

    protocol.handle(OFFLINE_SONG_SCHEME, async (request) => {
        const { hostname, pathname } = new URL(request.url);
        const [, token, server, song, name, extra] = pathname.split('/');
        if (
            hostname !== 'local' ||
            token !== playbackToken ||
            !/^[a-f0-9]{64}$/.test(server) ||
            !/^[a-f0-9]{64}$/.test(song) ||
            !(name === 'cover' || /^audio(\.[a-z0-9]{1,10})?$/.test(name)) ||
            extra !== undefined ||
            !['GET', 'HEAD'].includes(request.method)
        ) {
            return new Response(null, { status: 404 });
        }

        try {
            const download = await readDownload(join(cacheRoot(), server, song));
            if (name === 'cover' && download?.coverType) {
                const bytes = await readFile(join(cacheRoot(), server, song, 'cover'));
                return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), {
                    headers: {
                        'Access-Control-Allow-Origin': '*',
                        'Content-Type': download.coverType,
                        'X-Content-Type-Options': 'nosniff',
                    },
                });
            }
            if (!download || name !== download.name) {
                return new Response(null, { status: 404 });
            }

            const { contentType, file, size } = download;
            const headers = new Headers({
                'Accept-Ranges': 'bytes',
                'Access-Control-Allow-Origin': '*',
                'Cache-Control': 'no-store',
                'Content-Type': contentType,
                'X-Content-Type-Options': 'nosniff',
            });
            const range = request.headers.get('range');
            const bounds = range ? getByteRange(range, size) : { end: size - 1, start: 0 };
            if (!bounds) {
                headers.set('Content-Range', `bytes */${size}`);
                return new Response(null, { headers, status: 416 });
            }

            const { end, start } = bounds;
            headers.set('Content-Length', String(end - start + 1));
            if (range) {
                headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
            }

            const body =
                request.method === 'HEAD'
                    ? null
                    : (Readable.toWeb(createReadStream(file, { end, start }), {
                          strategy: {
                              highWaterMark: 64 * 1024,
                              size: (chunk: Uint8Array) => chunk.byteLength,
                          },
                      }) as ReadableStream);
            return new Response(body, { headers, status: range ? 206 : 200 });
        } catch {
            return new Response(null, { status: 404 });
        }
    });
};
