import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { ItemTableList } from '/@/renderer/components/item-list/item-table-list/item-table-list';
import { ItemTableListColumn } from '/@/renderer/components/item-list/item-table-list/item-table-list-column';
import { ItemControls } from '/@/renderer/components/item-list/types';
import {
    resolveOfflineTracks,
    useDownloads,
} from '/@/renderer/features/offline-songs/downloads.store';
import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import { TrackSummary } from '/@/renderer/features/offline-songs/playlist-cache';
import { confirmDownloadRemoval } from '/@/renderer/features/offline-songs/remove-downloads';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { FilterBar } from '/@/renderer/features/shared/components/filter-bar';
import {
    LibraryHeader,
    LibraryHeaderMenu,
} from '/@/renderer/features/shared/components/library-header';
import {
    useCurrentServerId,
    useListSettings,
    usePlaybackType,
    usePlayerSong,
} from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem, Song } from '/@/shared/types/domain-types';
import { ItemListKey, Play, PlayerType } from '/@/shared/types/types';

const OfflineCell = (props: ItemTableListColumn) => {
    const row = props.getRowItem?.(props.rowIndex) as undefined | { unavailable?: boolean };
    if (!row?.unavailable) return <ItemTableListColumn {...props} />;
    return (
        <div inert style={{ display: 'contents' }}>
            <ItemTableListColumn
                {...props}
                controls={{}}
                style={{ ...props.style, opacity: 0.42, pointerEvents: 'none' }}
            />
        </div>
    );
};

interface OfflineTracksProps {
    imageUrl?: null | string;
    route: string;
    songs: Map<string, Song>;
    title: string;
    tracks: TrackSummary[];
    type: LibraryItem;
}

export const OfflineTracks = ({
    imageUrl,
    route,
    songs,
    title,
    tracks,
    type,
}: OfflineTracksProps) => {
    const { t } = useTranslation();
    const offline = useOffline();
    const serverId = useCurrentServerId();
    const { playlistId } = useParams();
    const saved = useDownloads((state) =>
        state.playlists.some((entry) => entry.serverId === serverId && entry.id === playlistId),
    );
    const player = usePlayer();
    const current = usePlayerSong();
    const playback = usePlaybackType();
    const canPlay = playback === PlayerType.LOCAL || playback === PlayerType.WEB;
    const playlist = type === LibraryItem.PLAYLIST;
    const { table } = useListSettings(playlist ? ItemListKey.PLAYLIST_SONG : ItemListKey.SONG);
    const [reverse, setReverse] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [search, setSearch] = useState<null | string>(null);
    const [localOnly, setLocalOnly] = useState(false);
    const { data, playable } = useMemo(() => {
        const term = search?.trim().toLowerCase();
        const filtered = tracks.filter(
            (track) =>
                (!localOnly || songs.has(track.id)) &&
                (!term ||
                    [track.name, track.album, track.artistName].some((s) =>
                        s?.toLowerCase().includes(term),
                    )),
        );
        const { playable, rows } = resolveOfflineTracks(
            reverse ? filtered.reverse() : filtered,
            songs,
        );
        const data = rows.map(({ song, track }, index) => ({
            _itemType: LibraryItem.SONG,
            _serverId: serverId,
            albumArtists: [],
            artists: [],
            duration: 0,
            genres: [],
            ...track,
            ...song,
            imageId: null,
            imageUrl: song?.imageUrl ?? null,
            playlistItemId: String(index),
            unavailable: !song || !canPlay,
        }));
        return { data, playable };
    }, [canPlay, tracks, songs, search, localOnly, reverse, serverId]);
    const controls = useMemo<Partial<ItemControls>>(
        () => ({
            onDoubleClick: ({ item, meta }) => {
                const song = item && songs.get(item.id);
                if (song && canPlay)
                    player.addToQueueByData(
                        meta?.singleSongOnly ? [song] : playable,
                        meta?.playType ?? Play.NOW,
                        song.id,
                    );
            },
            onFavorite: () => {},
            onMore: ({ item }) => {
                const song = item && songs.get(item.id);
                if (song) confirmDownloadRemoval(serverId, { songs: [song] });
            },
            onPlay: ({ item, playType }) => {
                const song = item && songs.get(item.id);
                if (song && canPlay) player.addToQueueByData([song], playType);
            },
            onRating: () => {},
        }),
        [canPlay, playable, player, serverId, songs],
    );
    const menu = (
        <LibraryHeaderMenu
            onPlay={
                canPlay && playable.length
                    ? (mode) => player.addToQueueByData(playable, mode)
                    : undefined
            }
        />
    );
    const searchControl = (
        <Group gap="xs" wrap="nowrap">
            {search !== null && (
                <TextInput
                    aria-label={t('page.sidebar.search')}
                    autoFocus
                    onChange={(e) => setSearch(e.currentTarget.value)}
                    value={search}
                />
            )}
            <ActionIcon
                aria-label={t('page.sidebar.search')}
                icon="search"
                onClick={() => setSearch(search === null ? '' : null)}
                variant="subtle"
            />
        </Group>
    );
    return (
        <>
            {!collapsed && (
                <LibraryHeader
                    compact
                    imageUrl={imageUrl}
                    item={{ route, type }}
                    title={title}
                    topRight={searchControl}
                >
                    {menu}
                </LibraryHeader>
            )}
            <FilterBar>
                <Group justify="space-between" px="xs" wrap="wrap">
                    <Group gap="sm">
                        {collapsed ? (
                            <>
                                <Text fw={700}>{title}</Text>
                                {menu}
                                {searchControl}
                            </>
                        ) : (
                            <Group gap="xs">
                                <Icon icon="arrowLeftRight" />
                                <Text>{t('entity.track', { count: 2 })}</Text>
                            </Group>
                        )}
                        <ActionIcon
                            aria-label={t('page.offlineSongs.reverse')}
                            icon={reverse ? 'sortDesc' : 'sortAsc'}
                            onClick={() => setReverse(!reverse)}
                            variant="subtle"
                        />
                        <ActionIcon
                            aria-pressed={localOnly}
                            icon="filter"
                            onClick={() => setLocalOnly(!localOnly)}
                            tooltip={{ label: t('page.offlineSongs.songs') }}
                            variant={localOnly ? 'filled' : 'subtle'}
                        />
                        <ActionIcon
                            icon="refresh"
                            loading={offline?.checking}
                            onClick={offline?.retry}
                            tooltip={{ label: t('common.retry') }}
                            variant="subtle"
                        />
                        {playlistId && saved && (
                            <DropdownMenu>
                                <DropdownMenu.Target>
                                    <ActionIcon
                                        aria-label={t('page.offlineSongs.removePlaylist')}
                                        icon="ellipsisHorizontal"
                                        variant="subtle"
                                    />
                                </DropdownMenu.Target>
                                <DropdownMenu.Dropdown>
                                    <DropdownMenu.Item
                                        leftSection={<Icon icon="remove" />}
                                        onClick={() =>
                                            confirmDownloadRemoval(serverId, [playlistId])
                                        }
                                    >
                                        {t('page.offlineSongs.removePlaylist')}
                                    </DropdownMenu.Item>
                                </DropdownMenu.Dropdown>
                            </DropdownMenu>
                        )}
                    </Group>
                    <Group gap="sm">
                        <Text isMuted size="sm">
                            {canPlay
                                ? t('page.offlineSongs.playlistCount', {
                                      saved: playable.length,
                                      total: data.length,
                                  })
                                : t('page.offlineSongs.localPlayerRequired')}
                        </Text>
                        <Icon icon="wifiOff" />
                        <ActionIcon
                            aria-label={t('page.offlineSongs.toggleHeader')}
                            icon={collapsed ? 'arrowDownS' : 'arrowUpS'}
                            onClick={() => setCollapsed(!collapsed)}
                            variant="subtle"
                        />
                    </Group>
                </Group>
            </FilterBar>
            <ItemTableList
                {...table}
                activeRowId={current?.id}
                CellComponent={OfflineCell}
                data={data}
                enableDrag={false}
                enableExpansion={false}
                enableSelection={false}
                getRowId="playlistItemId"
                itemType={playlist ? LibraryItem.PLAYLIST_SONG : LibraryItem.SONG}
                overrideControls={controls}
            />
        </>
    );
};
