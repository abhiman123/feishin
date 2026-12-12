import { ipcRenderer } from 'electron';

import type { ImageRequest, Song } from '../shared/types/domain-types';

export const offlineSongs = {
    getCoverUrl: (serverId: string, songId: string): Promise<null | string> =>
        ipcRenderer.invoke('offline-song-cover', serverId, songId),
    getUrl: (serverId: string, songId: string, native = false): Promise<string | undefined> =>
        ipcRenderer.invoke('offline-song-url', serverId, songId, native),
    list: (serverId: string): Promise<Song[]> => ipcRenderer.invoke('offline-song-list', serverId),
    remove: (serverId: string, songId: string): Promise<void> =>
        ipcRenderer.invoke('offline-song-remove', serverId, songId),
    save: (song: Song, url: string, coverRequest?: ImageRequest): Promise<void> =>
        ipcRenderer.invoke('offline-song-save', song, url, coverRequest),
};
