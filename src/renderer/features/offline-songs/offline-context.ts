import { createContext, useContext } from 'react';

import { AppRoute } from '/@/renderer/router/routes';

export const OfflineContext = createContext<null | { checking: boolean; retry: () => void }>(null);
export const useOffline = () => useContext(OfflineContext);
export const offlineRoutes: string[] = [
    AppRoute.HOME,
    AppRoute.FAVORITES,
    AppRoute.LIBRARY_ALBUMS,
    AppRoute.LIBRARY_ARTISTS,
    AppRoute.LIBRARY_ALBUM_ARTISTS,
    AppRoute.LIBRARY_GENRES,
    AppRoute.PLAYLISTS,
    AppRoute.DOWNLOADS,
    AppRoute.LIBRARY_SONGS,
    AppRoute.SETTINGS,
    AppRoute.NOW_PLAYING,
];
