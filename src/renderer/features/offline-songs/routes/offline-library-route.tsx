import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';

import { useDownloads } from '/@/renderer/features/offline-songs/downloads.store';
import { OfflineAlbums } from '/@/renderer/features/offline-songs/offline-albums';
import {
    categoryEntries,
    OfflineCategories,
} from '/@/renderer/features/offline-songs/offline-categories';
import { OfflineHome } from '/@/renderer/features/offline-songs/offline-home';
import {
    offlineSongs,
    offlineSongsKey,
} from '/@/renderer/features/offline-songs/offline-songs-api';
import { OfflineTracks } from '/@/renderer/features/offline-songs/offline-tracks';
import {
    useCachedPlaylists,
    useCachedTracks,
} from '/@/renderer/features/offline-songs/playlist-cache';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem } from '/@/shared/types/domain-types';

const OfflineLibrary = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const { pathname } = useLocation();
    const { albumArtistId, albumId, artistId, genreId, playlistId = '' } = useParams();
    const saved = useDownloads((state) => state.playlists);
    const index = useCachedPlaylists(serverId);
    const cached = useCachedTracks(serverId, playlistId);
    const downloads = useQuery({
        networkMode: 'always',
        queryFn: () => offlineSongs!.list(serverId),
        queryKey: offlineSongsKey(serverId),
        retry: false,
    });
    const songs = useMemo(
        () => new Map(downloads.data?.map((song) => [song.id, song])),
        [downloads.data],
    );
    if (downloads.isLoading || cached.isLoading || index.isLoading) return <Spinner container />;
    if (!downloads.data)
        return (
            <Text p="md" role="alert">
                {t('page.offlineSongs.listError')}
            </Text>
        );
    const all = downloads.data;
    const content = () => {
        if (pathname === AppRoute.LIBRARY_ALBUMS) return <OfflineAlbums songs={all} />;
        if (playlistId) {
            const playlist = index.data?.find(({ id }) => id === playlistId);
            const snapshot = saved.find(
                (entry) => entry.serverId === serverId && entry.id === playlistId,
            );
            const tracks =
                cached.data ??
                snapshot?.songIds.map(
                    (id, i) =>
                        songs.get(id) ?? {
                            album: null,
                            artistName: '',
                            id,
                            name: t('page.offlineSongs.unknownTrack', { number: i + 1 }),
                        },
                );
            if (!tracks)
                return (
                    <Text isMuted p="md">
                        {t('page.offlineSongs.uncached')}
                    </Text>
                );
            return (
                <OfflineTracks
                    route={AppRoute.PLAYLISTS}
                    songs={songs}
                    title={playlist?.name ?? snapshot?.name ?? t('page.sidebar.playlists')}
                    tracks={tracks}
                    type={LibraryItem.PLAYLIST}
                />
            );
        }
        if (pathname === AppRoute.LIBRARY_GENRES)
            return <OfflineCategories field="genres" songs={all} />;
        if (pathname === AppRoute.LIBRARY_ARTISTS)
            return <OfflineCategories field="artists" songs={all} />;
        if (pathname === AppRoute.LIBRARY_ALBUM_ARTISTS)
            return <OfflineCategories field="albumArtists" songs={all} />;
        if (pathname === AppRoute.HOME || pathname === AppRoute.PLAYLISTS) {
            return <OfflineHome songs={all} />;
        }
        let tracks = all;
        let title = t('page.sidebar.tracks');
        let type: LibraryItem = LibraryItem.SONG;
        let route = AppRoute.LIBRARY_SONGS;
        if (albumId) {
            tracks = all
                .filter((s) => (s.albumId || s.id) === albumId)
                .sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);
            type = LibraryItem.ALBUM;
            title = tracks[0]?.album ?? tracks[0]?.name ?? t('page.sidebar.albums');
            route = AppRoute.LIBRARY_ALBUMS;
        } else if (artistId || albumArtistId || genreId) {
            const key = genreId ? 'genres' : albumArtistId ? 'albumArtists' : 'artists';
            const id = genreId || albumArtistId || artistId;
            tracks = all.filter((song) =>
                categoryEntries(song, key).some((entry) => entry.id === id),
            );
            title =
                (tracks[0] &&
                    categoryEntries(tracks[0], key).find((entry) => entry.id === id)?.name) ??
                t('page.sidebar.tracks');
            type = genreId
                ? LibraryItem.GENRE
                : albumArtistId
                  ? LibraryItem.ALBUM_ARTIST
                  : LibraryItem.ARTIST;
            route = genreId
                ? AppRoute.LIBRARY_GENRES
                : albumArtistId
                  ? AppRoute.LIBRARY_ALBUM_ARTISTS
                  : AppRoute.LIBRARY_ARTISTS;
        } else if (pathname === AppRoute.FAVORITES) {
            title = t('page.sidebar.favorites');
            tracks = all.filter((s) => s.userFavorite);
        }
        return (
            <OfflineTracks
                imageUrl={tracks.find((song) => song.imageUrl)?.imageUrl}
                route={route}
                songs={songs}
                title={title}
                tracks={tracks}
                type={type}
            />
        );
    };
    return <AnimatedPage key={pathname}>{content()}</AnimatedPage>;
};

export default OfflineLibrary;
