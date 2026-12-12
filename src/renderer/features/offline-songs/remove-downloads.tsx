import { closeModal, openModal } from '@mantine/modals';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import i18n from '/@/i18n/i18n';
import { queryKeys } from '/@/renderer/api/query-keys';
import {
    DownloadedPlaylist,
    playlistRemovalIds,
    useDownloads,
} from '/@/renderer/features/offline-songs/downloads.store';
import {
    offlineSongs,
    offlineSongsKey,
} from '/@/renderer/features/offline-songs/offline-songs-api';
import { queryClient } from '/@/renderer/lib/react-query';
import { logger } from '/@/renderer/utils/logger';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Song } from '/@/shared/types/domain-types';

type Removal =
    'all' | { entries?: DownloadedPlaylist[]; playlistIds: string[] } | { songIds: string[] };

export async function removeDownloads(serverId: string, target: Removal) {
    if (!offlineSongs || !serverId) throw new Error('Offline storage unavailable');
    const { direct, playlists } = useDownloads.getState();
    const selected = target !== 'all' && 'playlistIds' in target ? target.playlistIds : [];
    const songs = queryClient.getQueryData<Song[]>(offlineSongsKey(serverId));
    const ids =
        target === 'all'
            ? (await offlineSongs.list(serverId)).map((song) => song.id)
            : 'songIds' in target
              ? [...new Set(target.songIds)]
              : playlistRemovalIds(
                    [
                        ...playlists.filter(
                            (entry) =>
                                entry.serverId !== serverId ||
                                !target.entries?.some((item) => item.id === entry.id),
                        ),
                        ...(target.entries ?? []),
                    ],
                    serverId,
                    target.playlistIds,
                    direct[serverId] ?? [],
                );
    const removed = new Set<string>();
    try {
        for (const id of ids) {
            await offlineSongs.remove(serverId, id);
            removed.add(id);
        }
    } finally {
        const complete = removed.size === ids.length;
        const remaining =
            songs && new Set(songs.filter((song) => !removed.has(song.id)).map((song) => song.id));
        const [server, resource] = queryKeys.songs.stream(serverId);
        useDownloads.setState((state) => ({
            direct: {
                ...state.direct,
                [serverId]:
                    target === 'all' && complete
                        ? []
                        : (state.direct[serverId] ?? []).filter((id) => !removed.has(id)),
            },
            playlists: state.playlists.filter((entry) => {
                if (entry.serverId !== serverId) return true;
                if (complete && (target === 'all' || selected.includes(entry.id))) return false;
                if (target !== 'all' && 'songIds' in target && remaining)
                    return entry.songIds.some((id) => remaining.has(id));
                return true;
            }),
        }));
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: offlineSongsKey(serverId) }),
            queryClient.invalidateQueries({
                predicate: ({ queryKey }) =>
                    queryKey[0] === server &&
                    queryKey[1] === resource &&
                    typeof queryKey[2] === 'string' &&
                    removed.has(queryKey[2]),
            }),
        ]);
    }
}

const RemoveConfirmation = ({
    close,
    message,
    serverId,
    target,
}: {
    close: () => void;
    message: string;
    serverId: string;
    target: Removal;
}) => {
    const { t } = useTranslation();
    const remove = useMutation({
        mutationFn: () => removeDownloads(serverId, target),
        networkMode: 'always',
        onError: (error) => {
            logger.warn('Could not remove downloads', { error, serverId });
            toast.error({ message: t('page.offlineSongs.removeError') });
        },
        onSuccess: () => {
            close();
            toast.success({ message: t('page.offlineSongs.removed') });
        },
        retry: false,
    });
    return (
        <ConfirmModal
            labels={{ confirm: 'Remove' }}
            loading={remove.isPending}
            onCancel={close}
            onConfirm={() => remove.mutate()}
        >
            <Text>{message}</Text>
        </ConfirmModal>
    );
};

export function confirmDownloadRemoval(
    serverId: string,
    selection: 'all' | string[] | { playlists: DownloadedPlaylist[] } | { songs: Song[] },
) {
    let target: Removal;
    let message: string;
    if (selection === 'all') {
        target = 'all';
        message = i18n.t('page.offlineSongs.confirmRemoveAll');
    } else if ('songs' in selection) {
        target = { songIds: selection.songs.map((song) => song.id) };
        message = i18n.t('page.offlineSongs.confirmRemoveTracks', {
            count: new Set(target.songIds).size,
        });
    } else {
        const entries = Array.isArray(selection)
            ? useDownloads
                  .getState()
                  .playlists.filter(
                      (entry) => entry.serverId === serverId && selection.includes(entry.id),
                  )
            : selection.playlists;
        if (!entries.length) return;
        const { direct, playlists } = useDownloads.getState();
        const playlistIds = entries.map((entry) => entry.id);
        const kept = playlists.filter(
            (entry) => entry.serverId === serverId && !playlistIds.includes(entry.id),
        );
        const removable = playlistRemovalIds(
            [...kept, ...entries],
            serverId,
            playlistIds,
            direct[serverId] ?? [],
        );
        if (
            !removable.length &&
            !playlists.some(
                (entry) => entry.serverId === serverId && playlistIds.includes(entry.id),
            )
        ) {
            toast.info({ message: i18n.t('page.offlineSongs.sharedOnly') });
            return;
        }
        target = { entries, playlistIds };
        message = i18n.t('page.offlineSongs.confirmRemovePlaylist', {
            names: entries.map((entry) => entry.name).join(', '),
        });
    }
    const modalId: string = openModal({
        children: (
            <RemoveConfirmation
                close={() => closeModal(modalId)}
                message={message}
                serverId={serverId}
                target={target}
            />
        ),
        title:
            selection === 'all'
                ? i18n.t('page.offlineSongs.removeAll')
                : i18n.t('page.offlineSongs.removePlaylist'),
    });
}
