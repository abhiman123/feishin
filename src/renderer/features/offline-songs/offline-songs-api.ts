import isElectron from 'is-electron';

import { logger } from '/@/renderer/utils/logger';

export const offlineSongs = isElectron() ? window.api?.offlineSongs : undefined;

export const offlineSongsKey = (serverId: string) => [serverId, 'offline-songs'] as const;

export const getOfflineSongUrl = async (serverId: string, songId: string, native = false) => {
    try {
        return await offlineSongs?.getUrl(serverId, songId, native);
    } catch (error) {
        logger.warn('Could not check for offline song', { error, serverId, songId });
        return undefined;
    }
};
