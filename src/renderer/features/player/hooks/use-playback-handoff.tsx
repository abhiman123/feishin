import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '/@/renderer/api';
import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import { createHandoff, heartbeatMs } from '/@/renderer/features/player/hooks/playback-handoff';
import { useHandoffSupported } from '/@/renderer/features/player/hooks/use-handoff-supported';
import { useIsRadioActive } from '/@/renderer/features/radio/hooks/use-radio-player';
import {
    useCurrentServerId,
    usePlaybackType,
    usePlayerHydrated,
    usePlayerStore,
    useSettingsStore,
    useTimestampStoreBase,
} from '/@/renderer/store';
import { useAuthStore } from '/@/renderer/store/auth.store';
import { logger } from '/@/renderer/utils/logger';
import { Button } from '/@/shared/components/button/button';
import { toast } from '/@/shared/components/toast/toast';
import { PlayerShuffle, PlayerStatus, PlayerType } from '/@/shared/types/types';

export const PlaybackHandoff = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const supported = useHandoffSupported();
    const enabled = useSettingsStore((state) => state.general.playbackHandoff);
    const hydrated = usePlayerHydrated();
    const offline = useOffline();
    const radio = useIsRadioActive();
    const output = usePlaybackType();

    useEffect(() => {
        if (
            !enabled ||
            !supported ||
            !serverId ||
            !hydrated ||
            offline ||
            radio ||
            (output !== PlayerType.WEB && output !== PlayerType.LOCAL)
        )
            return;
        const device = useAuthStore.getState().deviceId.slice(0, 12);
        const controller = new AbortController();
        const apiClientProps = { serverId, signal: controller.signal };
        const playing = () => usePlayerStore.getState().player.status === PlayerStatus.PLAYING;
        let notification: string | undefined;
        const hide = () => {
            if (notification) toast.hide(notification);
            notification = undefined;
        };
        const handoff = createHandoff(device, {
            offer: (queue) => {
                hide();
                if (!queue) return;
                const seconds = Math.floor(queue.positionMs / 1000);
                const position =
                    Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
                const song = queue.entry[queue.currentIndex].name;
                notification = toast.info({
                    autoClose: false,
                    title: (
                        <Button
                            onClick={() => {
                                hide();
                                void handoff.accept();
                            }}
                            variant="subtle"
                        >
                            {t('setting.resumeFromDevice', { position, song })}
                        </Button>
                    ),
                });
            },
            playing,
            read: () => api.controller.getPlayQueue({ apiClientProps }),
            report: (accept) => {
                if (accept) toast.error({ message: t('setting.handoffUnavailable') });
                else logger.debug('Playback handoff unavailable', { serverId });
            },
            resume: (queue) => {
                const state = usePlayerStore.getState();
                if (state.player.shuffle !== PlayerShuffle.NONE)
                    state.setShuffle(PlayerShuffle.NONE);
                state.setQueue(queue.entry, queue.currentIndex, queue.positionMs / 1000);
            },
            snapshot: () => {
                const state = usePlayerStore.getState();
                const { items } = state.getQueue();
                const current = state.getCurrentSong();
                if (!current || items.some((song) => song._serverId !== serverId)) return;
                const currentIndex = items.findIndex(
                    (song) => song._uniqueId === current._uniqueId,
                );
                if (currentIndex < 0) return;
                return {
                    currentIndex,
                    positionMs: Math.max(
                        0,
                        Math.round(useTimestampStoreBase.getState().timestamp * 1000),
                    ),
                    songs: items.map((song) => song.id),
                };
            },
            write: (query) => api.controller.savePlayQueue({ apiClientProps, query }),
        });
        const refresh = () => {
            if (navigator.onLine && (playing() || !document.hidden)) void handoff.sync();
        };
        const unsubscribe = usePlayerStore.subscribe(
            (state) => state.player.status,
            () => {
                void handoff.change();
            },
        );
        void handoff.change();
        const timer = window.setInterval(refresh, heartbeatMs);
        window.addEventListener('focus', refresh);
        window.addEventListener('online', refresh);
        return () => {
            controller.abort();
            unsubscribe();
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
            window.removeEventListener('online', refresh);
            handoff.dispose();
        };
    }, [enabled, supported, serverId, hydrated, offline, radio, output, t]);
    return null;
};
