import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { PageHeader } from '/@/renderer/components/page-header/page-header';
import { ListContext } from '/@/renderer/context/list-context';
import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import { offlineAlbums } from '/@/renderer/features/offline-songs/offline-home';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { FilterBar } from '/@/renderer/features/shared/components/filter-bar';
import { LibraryHeaderBar } from '/@/renderer/features/shared/components/library-header-bar';
import { ListWithSidebarContainer } from '/@/renderer/features/shared/components/list-with-sidebar-container';
import {
    ArtistMultiSelectRow,
    GenreMultiSelectRow,
} from '/@/renderer/features/shared/components/multi-select-rows';
import { useListSettings } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Divider } from '/@/shared/components/divider/divider';
import { Group } from '/@/shared/components/group/group';
import { VirtualMultiSelect } from '/@/shared/components/multi-select/virtual-multi-select';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { Album, LibraryItem, Song } from '/@/shared/types/domain-types';
import { ItemListKey, Play } from '/@/shared/types/types';

const initial = {
    albumArtists: [] as string[],
    genres: [] as string[],
    isCompilation: 'none',
    isFavorited: 'none',
    isRated: 'none',
    recent: false,
};

function optionsFor(albums: Album[], field: 'albumArtists' | 'genres') {
    const options = new Map<
        string,
        {
            albumCount: number;
            imageUrl: string | undefined;
            label: string;
            songCount: null;
            value: string;
        }
    >();
    for (const album of albums) {
        for (const { id, name } of album[field]) {
            const entry = options.get(id);
            if (entry) entry.albumCount++;
            else
                options.set(id, {
                    albumCount: 1,
                    imageUrl: album.imageUrl ?? undefined,
                    label: name,
                    songCount: null,
                    value: id,
                });
        }
    }
    return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export const OfflineAlbums = ({ songs }: { songs: Song[] }) => {
    const { t } = useTranslation();
    const player = usePlayer();
    const offline = useOffline();
    const { grid } = useListSettings(ItemListKey.ALBUM);
    const [size, setSize] = useState(grid.size);
    const rows = useGridRows(LibraryItem.ALBUM, ItemListKey.ALBUM, size);
    const [open, setOpen] = useState(true);
    const [reverse, setReverse] = useState(false);
    const [search, setSearch] = useState<null | string>(null);
    const [filters, setFilters] = useState(initial);
    const [single, setSingle] = useState({ albumArtists: false, genres: false });
    const albums = useMemo(
        () =>
            offlineAlbums(songs).sort((a, b) =>
                a.name.localeCompare(b.name, undefined, { numeric: true }),
            ),
        [songs],
    );
    const options = useMemo(
        () => ({
            albumArtists: optionsFor(albums, 'albumArtists'),
            genres: optionsFor(albums, 'genres'),
        }),
        [albums],
    );
    const [since] = useState(() => Date.now() - 30 * 86400000);
    const visible = useMemo(() => {
        const term = search?.trim().toLowerCase();
        const match = (mode: string, value: boolean) => mode === 'none' || mode === String(value);
        const result = albums.filter(
            (album) =>
                (!term ||
                    [album.name, album.albumArtistName].some((text) =>
                        text?.toLowerCase().includes(term),
                    )) &&
                match(filters.isFavorited, album.userFavorite) &&
                match(filters.isRated, !!album.userRating) &&
                match(filters.isCompilation, !!album.isCompilation) &&
                (!filters.recent ||
                    (album.lastPlayedAt && Date.parse(album.lastPlayedAt) >= since)) &&
                (!filters.albumArtists.length ||
                    album.albumArtists.some((a) => filters.albumArtists.includes(a.id))) &&
                (!filters.genres.length || album.genres.some((g) => filters.genres.includes(g.id))),
        );
        return reverse ? result.reverse() : result;
    }, [albums, filters, reverse, search, since]);
    const play = (id?: string, mode = Play.NOW) => {
        const tracks = visible.find((album) => album.id === id)?.songs;
        if (tracks?.length) player.addToQueueByData(tracks, mode);
    };
    return (
        <ListContext.Provider value={{ isSidebarOpen: open, pageKey: ItemListKey.ALBUM }}>
            <PageHeader>
                <LibraryHeaderBar ignoreMaxWidth>
                    {!!visible.length && (
                        <LibraryHeaderBar.PlayButton
                            itemType={LibraryItem.ALBUM}
                            songs={visible.flatMap((album) => album.songs ?? [])}
                        />
                    )}
                    <LibraryHeaderBar.Title>{t('page.albumList.title')}</LibraryHeaderBar.Title>
                    <LibraryHeaderBar.Badge>{visible.length}</LibraryHeaderBar.Badge>
                </LibraryHeaderBar>
                <Group wrap="nowrap">
                    {search !== null && (
                        <TextInput
                            aria-label={t('page.sidebar.search')}
                            autoFocus
                            onChange={(event) => setSearch(event.currentTarget.value)}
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
            </PageHeader>
            <FilterBar>
                <Group justify="space-between" px="xs">
                    <Group gap="sm">
                        <Text>{t('common.name')}</Text>
                        <Divider orientation="vertical" />
                        <ActionIcon
                            aria-label={t('page.offlineSongs.reverseAlbums')}
                            icon={reverse ? 'sortDesc' : 'sortAsc'}
                            onClick={() => setReverse(!reverse)}
                            variant="subtle"
                        />
                        <ActionIcon
                            aria-label={t('common.filters')}
                            aria-pressed={open}
                            icon="filter"
                            onClick={() => setOpen(!open)}
                            variant="subtle"
                        />
                        <ActionIcon
                            icon="refresh"
                            loading={offline?.checking}
                            onClick={offline?.retry}
                            tooltip={{ label: t('common.retry') }}
                            variant="subtle"
                        />
                    </Group>
                    <ActionIcon
                        icon="layoutGrid"
                        onClick={() =>
                            setSize(
                                size === 'default'
                                    ? 'large'
                                    : size === 'large'
                                      ? 'compact'
                                      : 'default',
                            )
                        }
                        tooltip={{ label: t('page.offlineSongs.albumSize') }}
                        variant="subtle"
                    />
                </Group>
            </FilterBar>
            <ListWithSidebarContainer>
                <ListWithSidebarContainer.Sidebar>
                    <ScrollArea style={{ height: '100%' }}>
                        <Stack p="md">
                            <Group justify="space-between">
                                <Text fw={600} size="lg">
                                    {t('common.filters')}
                                </Text>
                                <Group gap="xs">
                                    <Button
                                        onClick={() => {
                                            setFilters(initial);
                                            setSearch(null);
                                        }}
                                        size="compact-sm"
                                        variant="subtle"
                                    >
                                        {t('common.reset')}
                                    </Button>
                                    <ActionIcon
                                        aria-label={t('common.filters')}
                                        icon="unpin"
                                        onClick={() => setOpen(false)}
                                        variant="subtle"
                                    />
                                </Group>
                            </Group>
                            {(['isFavorited', 'isRated', 'isCompilation'] as const).map((key) => (
                                <Stack gap="xs" key={key}>
                                    <Text fw={500} size="sm">
                                        {t(`filter.${key}`)}
                                    </Text>
                                    <SegmentedControl
                                        data={[
                                            { label: t('common.none'), value: 'none' },
                                            { label: t('common.yes'), value: 'true' },
                                            { label: t('common.no'), value: 'false' },
                                        ]}
                                        onChange={(value) =>
                                            setFilters({ ...filters, [key]: value })
                                        }
                                        size="sm"
                                        value={filters[key]}
                                    />
                                </Stack>
                            ))}
                            <Group justify="space-between">
                                <Text size="sm">{t('filter.isRecentlyPlayed')}</Text>
                                <Switch
                                    aria-label={t('filter.isRecentlyPlayed')}
                                    checked={filters.recent}
                                    onChange={(e) =>
                                        setFilters({ ...filters, recent: e.currentTarget.checked })
                                    }
                                />
                            </Group>
                            {(['albumArtists', 'genres'] as const).map((key) => (
                                <Stack key={key}>
                                    <Divider my="md" />
                                    <VirtualMultiSelect
                                        height={key === 'genres' ? 220 : 300}
                                        label={
                                            <Group justify="space-between" w="100%">
                                                <Text fw={500} size="sm">
                                                    {key === 'genres'
                                                        ? t('entity.genre', { count: 2 })
                                                        : t('entity.artist', { count: 2 })}
                                                </Text>
                                                <SegmentedControl
                                                    data={[
                                                        {
                                                            label: t('common.filter_single'),
                                                            value: 'single',
                                                        },
                                                        {
                                                            label: t('common.filter_multiple'),
                                                            value: 'multi',
                                                        },
                                                    ]}
                                                    onChange={(mode) => {
                                                        setSingle({
                                                            ...single,
                                                            [key]: mode === 'single',
                                                        });
                                                        if (mode === 'single')
                                                            setFilters({
                                                                ...filters,
                                                                [key]: filters[key].slice(0, 1),
                                                            });
                                                    }}
                                                    size="xs"
                                                    value={single[key] ? 'single' : 'multi'}
                                                />
                                            </Group>
                                        }
                                        onChange={(ids) =>
                                            setFilters({ ...filters, [key]: ids ?? [] })
                                        }
                                        options={options[key]}
                                        RowComponent={
                                            key === 'genres'
                                                ? GenreMultiSelectRow
                                                : ArtistMultiSelectRow
                                        }
                                        singleSelect={single[key]}
                                        value={filters[key]}
                                    />
                                </Stack>
                            ))}
                        </Stack>
                    </ScrollArea>
                </ListWithSidebarContainer.Sidebar>
                {visible.length ? (
                    <ItemGridList
                        data={visible}
                        enableDrag={false}
                        enableSelection={false}
                        gap={grid.itemGap}
                        itemsPerRow={grid.itemsPerRowEnabled ? grid.itemsPerRow : undefined}
                        itemType={LibraryItem.ALBUM}
                        overrideControls={{
                            onDoubleClick: ({ item }) => play(item?.id),
                            onFavorite: () => {},
                            onMore: () => {},
                            onPlay: ({ item, playType }) => play(item?.id, playType),
                            onRating: () => {},
                        }}
                        rows={rows}
                        size={size}
                    />
                ) : (
                    <Text isMuted p="md">
                        {songs.length
                            ? t('common.noResultsFromQuery')
                            : t('page.offlineSongs.empty')}
                    </Text>
                )}
            </ListWithSidebarContainer>
        </ListContext.Provider>
    );
};
