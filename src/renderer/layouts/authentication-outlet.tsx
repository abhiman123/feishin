import { Outlet } from 'react-router';

import { OfflineContext } from '/@/renderer/features/offline-songs/offline-context';
import { usePlaylistSync } from '/@/renderer/features/offline-songs/playlist-cache';
import { useServerAuthenticated } from '/@/renderer/hooks/use-server-authenticated';
import { Center } from '/@/shared/components/center/center';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { AuthState } from '/@/shared/types/types';

export const AuthenticationOutlet = () => {
    const { checking, ready: authState, retry } = useServerAuthenticated();
    usePlaylistSync(authState === AuthState.VALID);

    if (authState === AuthState.LOADING) {
        return (
            <Center h="100vh" w="100%">
                <Spinner container />
            </Center>
        );
    }

    return (
        <OfflineContext.Provider
            value={authState === AuthState.OFFLINE ? { checking, retry } : null}
        >
            <Outlet />
        </OfflineContext.Provider>
    );
};
