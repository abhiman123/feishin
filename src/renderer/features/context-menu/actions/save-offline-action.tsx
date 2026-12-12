import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { getItemImageRequest } from '/@/renderer/components/item-image/item-image';
import { fetchLocalLyrics } from '/@/renderer/features/lyrics/api/lyrics-api';
import {
    DownloadedPlaylist,
    formats,
    missingDownloads,
    startDownload,
    useDownloads,
} from '/@/renderer/features/offline-songs/downloads.store';
import {
    offlineSongs,
    offlineSongsKey,
} from '/@/renderer/features/offline-songs/offline-songs-api';
import { confirmDownloadRemoval } from '/@/renderer/features/offline-songs/remove-downloads';
import { fetchSongsByItemType } from '/@/renderer/features/player/context/player-context';
import { getArtistSongsById } from '/@/renderer/features/player/utils';
import { playlistsQueries } from '/@/renderer/features/playlists/api/playlists-api';
import { useCurrentServerId } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem, Playlist, Song } from '/@/shared/types/domain-types';

type SaveOfflineActionProps =
    | {
          ids: string[];
          itemType: LibraryItem.ALBUM | LibraryItem.ALBUM_ARTIST | LibraryItem.ARTIST;
      }
    | { playlists: Playlist[] }
    | { songs: Song[] };

export const SaveOfflineAction = (selection: SaveOfflineActionProps) => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const serverId = useCurrentServerId();

    const selectedPlaylists = 'playlists' in selection ? selection.playlists : [];
    const checkLocal = !!offlineSongs && !!serverId && !('ids' in selection);
    const local = useQuery({
        enabled: checkLocal,
        networkMode: 'always',
        queryFn: () => offlineSongs!.list(serverId),
        queryKey: offlineSongsKey(serverId),
        retry: false,
        staleTime: 0,
    });
    const lists = useQueries({
        queries: selectedPlaylists.map(({ id }) => ({
            ...playlistsQueries.songList({ query: { id }, serverId }),
            enabled: checkLocal,
            retry: false,
            staleTime: 0,
            throwOnError: false,
        })),
    });
    if (!offlineSongs || !serverId) return null;
    const checking = checkLocal && (local.isFetching || lists.some((list) => list.isFetching));
    const unavailable =
        checkLocal &&
        (!local.data || local.isError || lists.some((list) => !list.data || list.isError));
    const playlists: DownloadedPlaylist[] = selectedPlaylists.map(({ id, name }, index) => ({
        id,
        name,
        serverId,
        songIds: lists[index].data?.items.map((item) => item.id) ?? [],
    }));
    const selected =
        'songs' in selection ? selection.songs : lists.flatMap((list) => list.data?.items ?? []);
    const missing = missingDownloads(selected, local.data ?? [], serverId);
    if (checkLocal && !checking && !unavailable && selected.length && !missing.length) {
        return (
            <ContextMenu.Item
                leftIcon="remove"
                onSelect={() =>
                    confirmDownloadRemoval(
                        serverId,
                        playlists.length ? { playlists } : { songs: selected },
                    )
                }
            >
                {t('page.offlineSongs.removePlaylist')}
            </ContextMenu.Item>
        );
    }
    const storage = offlineSongs;

    const onSelect = async () => {
        const notification = toast.info({
            autoClose: false,
            loading: true,
            message: t('page.offlineSongs.preparing'),
            title: t('page.offlineSongs.downloading'),
        });
        const label =
            'playlists' in selection
                ? selection.playlists.map((item) => item.name).join(', ')
                : t('page.offlineSongs.downloading');
        const job = startDownload(notification, serverId, label);
        try {
            const { covers, format, lyrics } = useDownloads.getState();
            const codec = formats.find((option) => option.format + option.bitrate === format);
            let songs: Song[];
            if (!('ids' in selection)) {
                songs = missing;
            } else if (selection.itemType === LibraryItem.ARTIST) {
                const response = await getArtistSongsById({
                    id: selection.ids,
                    queryClient,
                    serverId,
                });
                songs = response.items;
            } else {
                songs = await fetchSongsByItemType(queryClient, serverId, {
                    id: selection.ids,
                    itemType: selection.itemType,
                });
            }

            const uniqueSongs = [
                ...new Map(
                    songs.map((song) => [JSON.stringify([song._serverId, song.id]), song]),
                ).values(),
            ];
            if (uniqueSongs.length === 0) {
                toast.info({ message: t('page.offlineSongs.emptySelection') });
                return;
            }

            let saved = 0;
            job.update(0, uniqueSongs.length, 0);
            const savedIds = new Map<string, string[]>();
            for (const [index, song] of uniqueSongs.entries()) {
                toast.update({
                    id: notification,
                    message: t('page.offlineSongs.progress', {
                        current: index + 1,
                        total: uniqueSongs.length,
                    }),
                });
                try {
                    const apiClientProps = { serverId: song._serverId };
                    const url = codec
                        ? await api.controller.getStreamUrl({
                              apiClientProps,
                              query: { ...codec, id: song.id, transcode: true },
                          })
                        : api.controller.getDownloadUrl({ apiClientProps, query: { id: song.id } });
                    const coverRequest = covers
                        ? getItemImageRequest({
                              id: song.imageId,
                              imageUrl: song.imageUrl,
                              itemType: LibraryItem.SONG,
                              serverId: song._serverId,
                              size: 500,
                          })
                        : undefined;
                    const offlineLyrics = lyrics
                        ? await fetchLocalLyrics({ ...apiClientProps, song }).catch(() => {
                              logger.warn('Could not download lyrics', { songId: song.id });
                              return null;
                          })
                        : null;
                    await storage.save(
                        {
                            ...song,
                            ...(codec && {
                                bitDepth: null,
                                bitRate: codec.bitrate,
                                codec: codec.format,
                                container: codec.format,
                            }),
                            lyrics: lyrics ? song.lyrics : null,
                            offlineLyrics,
                        },
                        url,
                        coverRequest,
                    );
                    const ids = savedIds.get(song._serverId) ?? [];
                    ids.push(song.id);
                    savedIds.set(song._serverId, ids);
                    void queryClient.invalidateQueries({
                        queryKey: queryKeys.songs.stream(song._serverId, song.id),
                    });
                    saved += 1;
                } catch {
                    logger.warn('Could not save song for offline playback', {
                        serverId: song._serverId,
                        songId: song.id,
                    });
                }
                job.update(saved, uniqueSongs.length, index + 1 - saved);
            }

            if (saved && playlists.length) {
                const successful = new Set([
                    ...(local.data ?? []).map((song) => song.id),
                    ...(savedIds.get(serverId) ?? []),
                ]);
                const downloaded = playlists.filter((entry) =>
                    entry.songIds.some((id) => successful.has(id)),
                );
                useDownloads.setState((state) => ({
                    playlists: [
                        ...state.playlists.filter(
                            (entry) =>
                                entry.serverId !== serverId ||
                                !downloaded.some(({ id }) => id === entry.id),
                        ),
                        ...downloaded,
                    ],
                }));
            }

            for (const [changedServer, ids] of savedIds) {
                if (!playlists.length) {
                    useDownloads.setState(({ direct }) => ({
                        direct: {
                            ...direct,
                            [changedServer]: [
                                ...new Set([...(direct[changedServer] ?? []), ...ids]),
                            ],
                        },
                    }));
                }
                void queryClient.invalidateQueries({ queryKey: offlineSongsKey(changedServer) });
            }

            if (saved === uniqueSongs.length) {
                toast.success({ message: t('page.offlineSongs.saved', { count: saved }) });
            } else {
                toast.error({
                    message: t('page.offlineSongs.partialFailure', {
                        saved,
                        total: uniqueSongs.length,
                    }),
                });
            }
        } catch {
            logger.warn('Could not load song selection for offline download', { serverId });
            toast.error({ message: t('page.offlineSongs.selectionError') });
        } finally {
            job.finish();
            toast.hide(notification);
        }
    };

    return (
        <ContextMenu.Item
            disabled={
                checking ||
                unavailable ||
                ('ids' in selection ? !selection.ids.length : !selected.length)
            }
            leftIcon="download"
            onSelect={onSelect}
        >
            {checking
                ? t('page.offlineSongs.checking')
                : unavailable
                  ? t('page.offlineSongs.checkError')
                  : t('page.offlineSongs.save')}
        </ContextMenu.Item>
    );
};
