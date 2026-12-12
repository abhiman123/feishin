import { lazy } from 'react';
import { Outlet, useLocation } from 'react-router';

import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import { AppRoute } from '/@/renderer/router/routes';

const OfflineLibrary = lazy(() => import('./routes/offline-library-route'));

export const LibraryOutlet = () => {
    const offline = useOffline();
    const { pathname } = useLocation();
    if (
        !offline ||
        pathname === AppRoute.DOWNLOADS ||
        pathname === AppRoute.SETTINGS ||
        pathname === AppRoute.NOW_PLAYING
    ) {
        return <Outlet />;
    }
    return <OfflineLibrary />;
};
