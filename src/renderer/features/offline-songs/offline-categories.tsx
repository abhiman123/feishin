import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import {
    ALBUM_ARTIST_TABLE_COLUMNS,
    GENRE_TABLE_COLUMNS,
} from '/@/renderer/components/item-list/item-table-list/default-columns';
import { ItemTableList } from '/@/renderer/components/item-list/item-table-list/item-table-list';
import { ItemControls } from '/@/renderer/components/item-list/types';
import { PageHeader } from '/@/renderer/components/page-header/page-header';
import { ListContext } from '/@/renderer/context/list-context';
import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { FilterBar } from '/@/renderer/features/shared/components/filter-bar';
import { LibraryHeaderBar } from '/@/renderer/features/shared/components/library-header-bar';
import { ListConfigMenu } from '/@/renderer/features/shared/components/list-config-menu';
import { ListDisplayTypeToggleButton } from '/@/renderer/features/shared/components/list-display-type-toggle-button';
import { ListSortByDropdownControlled } from '/@/renderer/features/shared/components/list-sort-by-dropdown';
import { ListSortOrderToggleButtonControlled } from '/@/renderer/features/shared/components/list-sort-order-toggle-button';
import { RefreshButton } from '/@/renderer/features/shared/components/refresh-button';
import { SearchInput } from '/@/renderer/features/shared/components/search-input';
import { useListSettings } from '/@/renderer/store';
import { Divider } from '/@/shared/components/divider/divider';
import { Flex } from '/@/shared/components/flex/flex';
import { Group } from '/@/shared/components/group/group';
import { Select } from '/@/shared/components/select/select';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem, Song, SortOrder } from '/@/shared/types/domain-types';
import { ItemListKey, ListDisplayType, Play } from '/@/shared/types/types';

const pages = {
    albumArtists: { itemType: LibraryItem.ALBUM_ARTIST, pageKey: ItemListKey.ALBUM_ARTIST },
    artists: { itemType: LibraryItem.ARTIST, pageKey: ItemListKey.ARTIST },
    genres: { itemType: LibraryItem.GENRE, pageKey: ItemListKey.GENRE },
} as const;
type Field = keyof typeof pages;

export function categoryEntries(song: Song, field: Field, role = '') {
    if (field !== 'artists') return song[field];
    if (role === 'artist') return song.artists;
    if (role) return song.participants?.[role] ?? [];
    return [...song.artists, ...Object.values(song.participants ?? {}).flat()];
}

export function offlineCategories(songs: Song[], field: Field, role: string) {
    const groups = new Map<string, { name: string; tracks: Song[] }>();
    for (const song of songs) {
        for (const { id, name } of categoryEntries(song, field, role)) {
            const group = groups.get(id);
            if (!group) groups.set(id, { name, tracks: [song] });
            else if (group.tracks.at(-1) !== song) group.tracks.push(song);
        }
    }
    return Array.from(groups, ([id, { name, tracks }]) => ({
        _itemType: pages[field].itemType,
        _serverId: tracks[0]._serverId,
        _serverType: tracks[0]._serverType,
        albumCount: new Set(tracks.map((song) => song.albumId || song.id)).size,
        id,
        imageId: null,
        imageUrl: field === 'genres' ? null : tracks.find((song) => song.imageUrl)?.imageUrl,
        name,
        songCount: tracks.length,
        tracks,
    }));
}

export const OfflineCategories = ({ field, songs }: { field: Field; songs: Song[] }) => {
    const { t } = useTranslation();
    const player = usePlayer();
    const offline = useOffline();
    const { itemType, pageKey } = pages[field];
    const { display, grid, table } = useListSettings(pageKey);
    const rows = useGridRows(itemType, pageKey, grid.size);
    const [search, setSearch] = useState('');
    const [role, setRole] = useState('');
    const [sortBy, setSortBy] = useState('name');
    const [order, setOrder] = useState(SortOrder.ASC);
    const roles = useMemo(
        () =>
            field === 'artists'
                ? [
                      ...new Set([
                          'artist',
                          ...songs.flatMap((song) => Object.keys(song.participants ?? {})),
                      ]),
                  ].sort()
                : [],
        [field, songs],
    );
    const groups = useMemo(() => offlineCategories(songs, field, role), [songs, field, role]);
    const visible = useMemo(() => {
        const term = search.trim().toLowerCase();
        const result = groups.filter((group) => group.name.toLowerCase().includes(term));
        result.sort((a, b) => {
            const diff =
                sortBy === 'songCount'
                    ? a.songCount - b.songCount
                    : sortBy === 'albumCount'
                      ? a.albumCount - b.albumCount
                      : 0;
            return diff || a.name.localeCompare(b.name, undefined, { numeric: true });
        });
        return order === SortOrder.ASC ? result : result.reverse();
    }, [groups, search, sortBy, order]);
    const tracks = useMemo(() => [...new Set(visible.flatMap((group) => group.tracks))], [visible]);
    const play = (id?: string, mode = Play.NOW) => {
        const group = visible.find((entry) => entry.id === id);
        if (group) player.addToQueueByData(group.tracks, mode);
    };
    const overrideControls: ItemControls = {
        onDoubleClick: ({ item }) => play(item?.id),
        onFavorite: undefined,
        onMore: undefined,
        onPlay: ({ item, playType }) => play(item?.id, playType),
        onRating: undefined,
    };
    const list = {
        data: visible,
        enableDrag: false,
        enableSelection: false,
        itemType,
        overrideControls,
    };
    return (
        <ListContext.Provider value={{ itemCount: visible.length, pageKey }}>
            <Stack gap={0}>
                <PageHeader>
                    <LibraryHeaderBar ignoreMaxWidth>
                        {!!tracks.length && (
                            <LibraryHeaderBar.PlayButton itemType={itemType} songs={tracks} />
                        )}
                        <LibraryHeaderBar.Title>
                            {t(`page.sidebar.${field}`)}
                        </LibraryHeaderBar.Title>
                        <LibraryHeaderBar.Badge>{visible.length}</LibraryHeaderBar.Badge>
                    </LibraryHeaderBar>
                    <Group>
                        <SearchInput onChange={(event) => setSearch(event.target.value)} />
                    </Group>
                </PageHeader>
                <FilterBar>
                    <Flex justify="space-between">
                        <Group gap="sm" w="100%">
                            <ListSortByDropdownControlled
                                filters={[
                                    {
                                        defaultOrder: SortOrder.ASC,
                                        name: t('filter.name'),
                                        value: 'name',
                                    },
                                    {
                                        defaultOrder: SortOrder.DESC,
                                        name: t('page.sidebar.tracks'),
                                        value: 'songCount',
                                    },
                                    {
                                        defaultOrder: SortOrder.DESC,
                                        name: t('page.sidebar.albums'),
                                        value: 'albumCount',
                                    },
                                ]}
                                itemType={itemType}
                                setSortBy={setSortBy}
                                sortBy={sortBy}
                            />
                            <Divider orientation="vertical" />
                            <ListSortOrderToggleButtonControlled
                                setSortOrder={setOrder}
                                sortOrder={order}
                            />
                            {field === 'artists' && (
                                <>
                                    <Divider orientation="vertical" />
                                    <Select
                                        aria-label={t('page.sidebar.artists')}
                                        data={[
                                            { label: t('page.offlineSongs.allArtists'), value: '' },
                                            ...roles,
                                        ]}
                                        onChange={(value) => setRole(value ?? '')}
                                        value={role}
                                    />
                                </>
                            )}
                            <RefreshButton loading={offline?.checking} onClick={offline?.retry} />
                        </Group>
                        <Group gap="sm" wrap="nowrap">
                            <ListDisplayTypeToggleButton listKey={pageKey} />
                            <ListConfigMenu
                                listKey={pageKey}
                                tableColumnsData={
                                    field === 'genres'
                                        ? GENRE_TABLE_COLUMNS
                                        : ALBUM_ARTIST_TABLE_COLUMNS
                                }
                            />
                        </Group>
                    </Flex>
                </FilterBar>
            </Stack>
            {!visible.length ? (
                <Text isMuted p="md">
                    {songs.length ? t('common.noResultsFromQuery') : t('page.offlineSongs.empty')}
                </Text>
            ) : display === ListDisplayType.GRID ? (
                <ItemGridList
                    {...list}
                    gap={grid.itemGap}
                    itemsPerRow={grid.itemsPerRowEnabled ? grid.itemsPerRow : undefined}
                    rows={rows}
                    size={grid.size}
                />
            ) : (
                <ItemTableList {...table} {...list} enableExpansion={false} />
            )}
        </ListContext.Provider>
    );
};
