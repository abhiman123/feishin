import { useEffect, useRef } from 'react';

import { useHandoffSupported } from '/@/renderer/features/player/hooks/use-handoff-supported';
import { useSaveQueue } from '/@/renderer/features/player/hooks/use-queue-restore';
import { useCurrentServer, usePlayerSong, useSettingsStore } from '/@/renderer/store';
import { ServerType } from '/@/shared/types/domain-types';

export const useAutosave = () => {
    const server = useCurrentServer();
    const currentSong = usePlayerSong();
    const priorSongId = useRef<string | undefined>(undefined);
    const songCount = useRef(0);
    const supported = useHandoffSupported();
    const handoff = useSettingsStore((state) => state.general.playbackHandoff);
    const { count, enabled: autoSave } = useSettingsStore((state) => state.general.autoSave);
    const enabled = autoSave && !(supported && handoff);
    const { mutate: savePlayQueue } = useSaveQueue();

    useEffect(() => {
        if (enabled && server?.type && server.type !== ServerType.JELLYFIN) {
            if (currentSong?._uniqueId !== priorSongId.current) {
                if (songCount.current === count) {
                    savePlayQueue();
                    songCount.current = 1;
                } else {
                    songCount.current += 1;
                }

                priorSongId.current = currentSong?._uniqueId;
            }
        }
    }, [enabled, count, currentSong?._uniqueId, savePlayQueue, server?.type]);
};

export const AutosaveHook = () => {
    useAutosave();
    return null;
};
