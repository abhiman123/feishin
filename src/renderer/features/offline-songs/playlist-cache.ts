import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, set } from 'idb-keyval';
import { useEffect } from 'react';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { useDownloads } from '/@/renderer/features/offline-songs/downloads.store';
import { offlineSongs } from '/@/renderer/features/offline-songs/offline-songs-api';
import { playlistsQueries } from '/@/renderer/features/playlists/api/playlists-api';
import { useCurrentServerId } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import {
    Playlist,
    PlaylistListSort,
    Song,
    SongListResponse,
    SortOrder,
} from '/@/shared/types/domain-types';

export type PlaylistSummary = Pick<Playlist, 'duration' | 'id' | 'name' | 'songCount'>;
export type TrackSummary = Partial<Song> & Pick<Song, 'album' | 'artistName' | 'id' | 'name'>;
type CachedTracks = { tracks: TrackSummary[]; updated: number };

const indexKey = (serverId: string) => ['offline-playlists', serverId];
const tracksKey = (serverId: string, id: string) => ['offline-tracks', serverId, id];

const saveTracks = (serverId: string, id: string, songs: Song[]) =>
    set(tracksKey(serverId, id), {
        tracks: songs.map(
            ({
                album,
                albumId,
                artistName,
                artists,
                duration,
                genres,
                id,
                name,
                releaseYear,
                userFavorite,
                year,
            }) => ({
                album,
                albumId,
                artistName,
                artists: artists.map((artist) => ({ ...artist, imageUrl: null })),
                duration,
                genres: genres.map((genre) => ({ ...genre, imageUrl: null })),
                id,
                name,
                releaseYear,
                userFavorite,
                year,
            }),
        ),
        updated: Date.now(),
    });

export const usePlaylistSync = (online: boolean) => {
    const serverId = useCurrentServerId();
    const client = useQueryClient();
    const enabled = !!offlineSongs && online && !!serverId;
    const { data } = useQuery(
        playlistsQueries.list({
            options: { enabled, retry: false, throwOnError: false },
            query: { sortBy: PlaylistListSort.NAME, sortOrder: SortOrder.ASC, startIndex: 0 },
            serverId,
        }),
    );

    useEffect(() => {
        if (!enabled) return;
        return client.getQueryCache().subscribe((event) => {
            if (event.type !== 'updated' || event.action.type !== 'success' || event.action.manual)
                return;
            const [server, resource, type, id] = event.query.queryKey;
            if (
                server !== serverId ||
                resource !== 'playlists' ||
                type !== 'songList' ||
                typeof id !== 'string'
            )
                return;
            const result = event.query.state.data as SongListResponse;
            void saveTracks(serverId, id, result.items).catch(() =>
                logger.warn('Could not cache playlist tracks', { id, serverId }),
            );
        });
    }, [client, enabled, serverId]);

    useEffect(() => {
        if (!enabled || !data) return;
        const controller = new AbortController();
        const { signal } = controller;
        const sync = async () => {
            const summaries = data.items.map(({ duration, id, name, songCount }) => ({
                duration,
                id,
                name,
                songCount,
            }));
            await set(indexKey(serverId), summaries);
            // Fetch metadata sequentially, including playlists the user has never opened.
            for (const { id, songCount } of summaries) {
                if (signal.aborted) return;
                const cached = await get<CachedTracks>(tracksKey(serverId, id));
                if (
                    cached &&
                    cached.tracks[0]?.duration !== undefined &&
                    (songCount == null || cached.tracks.length === songCount) &&
                    Date.now() - cached.updated < 3600000
                )
                    continue;
                if (signal.aborted) return;
                try {
                    const result = await api.controller.getPlaylistSongList({
                        apiClientProps: { serverId, signal },
                        query: { id },
                    });
                    if (!signal.aborted) await saveTracks(serverId, id, result.items);
                } catch {
                    if (signal.aborted || !navigator.onLine) return;
                    logger.warn('Could not sync offline playlist', { id, serverId });
                }
            }
        };
        void sync().catch(() => logger.warn('Could not cache playlists', { serverId }));
        return () => controller.abort();
    }, [data, enabled, serverId]);
};

export function useCachedPlaylists(serverId: string) {
    const saved = useDownloads((state) => state.playlists);
    return useQuery({
        networkMode: 'always',
        queryFn: async () => (await get<PlaylistSummary[]>(indexKey(serverId))) ?? [],
        queryKey: queryKeys.playlists.offline(serverId),
        select: (items) => {
            const ids = new Set(items.map((item) => item.id));
            return [
                ...items,
                ...saved
                    .filter((item) => item.serverId === serverId && !ids.has(item.id))
                    .map(({ id, name, songIds }) => ({
                        duration: null,
                        id,
                        name,
                        songCount: songIds.length,
                    })),
            ];
        },
        staleTime: 0,
    });
}

export function useCachedTracks(serverId: string, id: string) {
    return useQuery({
        enabled: !!id,
        networkMode: 'always',
        queryFn: async () => (await get<CachedTracks>(tracksKey(serverId, id)))?.tracks ?? null,
        queryKey: queryKeys.playlists.offline(serverId, id),
        staleTime: 0,
    });
}
