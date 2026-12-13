import { CSSProperties, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import styles from '../home/components/featured-genres.module.css';
import { OfflineSidebar } from './offline-sidebar';

import { SingleFeatureCarousel } from '/@/renderer/components/feature-carousel/single-feature-carousel';
import {
    GridCarousel,
    useGridCarouselContainerQuery,
} from '/@/renderer/components/grid-carousel/grid-carousel-v2';
import { MemoizedItemCard } from '/@/renderer/components/item-card/item-card';
import { getTitlePath } from '/@/renderer/components/item-list/helpers/get-title-path';
import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { LibraryContainer } from '/@/renderer/features/shared/components/library-container';
import { AppRoute } from '/@/renderer/router/routes';
import { HomeItem, useHomeFeature, useHomeItems } from '/@/renderer/store';
import { Accordion } from '/@/shared/components/accordion/accordion';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { Stack } from '/@/shared/components/stack/stack';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';
import { Album, LibraryItem, Song } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';
import { stringToColor } from '/@/shared/utils/string-to-color';

export function offlineAlbums(songs: Song[]): Album[] {
    const albums = new Map<string, Album>();
    const ordered = [...songs].sort(
        (a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber,
    );
    for (const song of ordered) {
        const id = song.albumId || song.id;
        const existing = albums.get(id);
        if (existing) {
            existing.songs?.push(song);
            existing.userFavorite ||= song.userFavorite;
            existing.userRating = Math.max(existing.userRating ?? 0, song.userRating ?? 0);
            for (const genre of song.genres)
                if (!existing.genres.some((item) => item.id === genre.id))
                    existing.genres.push(genre);
            existing.duration = (existing.duration ?? 0) + song.duration;
            existing.songCount = (existing.songCount ?? 0) + 1;
            existing.imageUrl ??= song.imageUrl;
            existing.playCount = (existing.playCount ?? 0) + song.playCount;
            if (song.lastPlayedAt && song.lastPlayedAt > (existing.lastPlayedAt ?? ''))
                existing.lastPlayedAt = song.lastPlayedAt;
            continue;
        }
        albums.set(id, {
            ...song,
            _itemType: LibraryItem.ALBUM,
            albumArtistName: song.albumArtistName || song.artistName,
            discs: null,
            dominantColor: null,
            genres: [...song.genres],
            id,
            imageId: null,
            isCompilation: song.compilation,
            mbzId: song.mbzAlbumId,
            name: song.album || song.name,
            ratedAt: null,
            recordLabels: [],
            releaseType: song.mbzAlbumType,
            releaseTypes: [],
            songCount: 1,
            songs: [song],
            starredAt: null,
            trackYearRange: null,
            version: null,
        });
    }
    return [...albums.values()];
}

export const OfflineHome = ({ songs }: { songs: Song[] }) => {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const offline = useOffline();
    const player = usePlayer();
    const feature = useHomeFeature();
    const sections = useHomeItems();
    const rows = useGridRows(LibraryItem.ALBUM, ItemListKey.ALBUM);
    const container = useGridCarouselContainerQuery();
    const albums = useMemo(() => offlineAlbums(songs), [songs]);
    const featured = useMemo(() => albums.filter((album) => album.imageUrl), [albums]);
    const gallery = (title: string, items: Album[]) => (
        <GridCarousel
            cards={items.map((album) => ({
                content: (
                    <MemoizedItemCard
                        controls={{
                            onPlay: ({ playType }) =>
                                player.addToQueueByData(album.songs ?? [], playType),
                        }}
                        data={album}
                        itemType={LibraryItem.ALBUM}
                        rows={rows}
                        type="poster"
                        withControls
                    />
                ),
                id: album.id,
            }))}
            containerQuery={container}
            key={title}
            onNextPage={() => {}}
            onPrevPage={() => {}}
            title={title}
        />
    );
    const categories = useMemo(() => {
        const names = new Map<string, string>();
        for (const song of songs) {
            for (const item of song.genres) {
                names.set(item.id, item.name);
            }
        }
        return [...names].sort((a, b) => a[1].localeCompare(b[1]));
    }, [songs]);
    const categoryGrid = categories.length > 0 && (
        <div className={styles.container} key="categories">
            <Group justify="space-between">
                <TextTitle fw={700} order={3}>
                    {t('page.sidebar.genres')}
                </TextTitle>
                <Button
                    component={Link}
                    size="compact-sm"
                    to={AppRoute.LIBRARY_GENRES}
                    variant="subtle"
                >
                    {t('action.viewMore')}
                </Button>
            </Group>
            <div className={styles.grid}>
                {categories.slice(0, 15).map(([id, name]) => (
                    <div
                        className={styles.genreContainer}
                        key={id}
                        style={{ '--genre-color': stringToColor(name).color } as CSSProperties}
                    >
                        <Link
                            className={styles.genreLink}
                            to={getTitlePath(LibraryItem.GENRE, id)!}
                        >
                            <span className={styles.genreName}>{name}</span>
                        </Link>
                    </div>
                ))}
            </div>
        </div>
    );
    const playlistList = (
        <Accordion defaultValue="playlists" key="playlists">
            <OfflineSidebar />
        </Accordion>
    );
    if (pathname === AppRoute.PLAYLISTS)
        return <ScrollArea style={{ height: '100%' }}>{playlistList}</ScrollArea>;
    return (
        <ScrollArea style={{ height: '100%' }}>
            <LibraryContainer>
                <Stack gap="2xl" mb="5rem" pt="3rem" px="2rem" ref={container.ref}>
                    {feature && featured.length > 0 && <SingleFeatureCarousel data={featured} />}
                    {!songs.length && <Text isMuted>{t('page.offlineSongs.empty')}</Text>}
                    {sections
                        .filter((item) => !item.disabled)
                        .map(({ id }) => {
                            if (id === HomeItem.PLAYLISTS) return playlistList;
                            if (id === HomeItem.GENRES) return categoryGrid;
                            if (!albums.length) return null;
                            switch (id) {
                                case HomeItem.MOST_PLAYED:
                                    return gallery(
                                        t('page.home.mostPlayed'),
                                        [...albums].sort(
                                            (a, b) => (b.playCount ?? 0) - (a.playCount ?? 0),
                                        ),
                                    );
                                case HomeItem.RANDOM:
                                    return gallery(t('page.home.explore'), albums);
                                case HomeItem.RECENTLY_ADDED:
                                    return gallery(
                                        t('page.home.newlyAdded'),
                                        [...albums].sort((a, b) =>
                                            (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
                                        ),
                                    );
                                case HomeItem.RECENTLY_PLAYED:
                                    return gallery(
                                        t('page.home.recentlyPlayed'),
                                        [...albums].sort((a, b) =>
                                            (b.lastPlayedAt ?? '').localeCompare(
                                                a.lastPlayedAt ?? '',
                                            ),
                                        ),
                                    );
                                case HomeItem.RECENTLY_RELEASED:
                                    return gallery(
                                        t('page.home.recentlyReleased'),
                                        [...albums].sort(
                                            (a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0),
                                        ),
                                    );
                                default:
                                    return null;
                            }
                        })}
                    <Group justify="space-between">
                        <Button
                            component={Link}
                            leftSection={<Icon icon="playlist" />}
                            to={AppRoute.PLAYLISTS}
                            variant="subtle"
                        >
                            {t('page.sidebar.playlists')}
                        </Button>
                        <Button
                            leftSection={<Icon icon="wifiOff" />}
                            loading={offline?.checking}
                            onClick={offline?.retry}
                            variant="subtle"
                        >
                            {t('page.offlineSongs.offline')} · {t('common.retry')}
                        </Button>
                    </Group>
                </Stack>
            </LibraryContainer>
        </ScrollArea>
    );
};
