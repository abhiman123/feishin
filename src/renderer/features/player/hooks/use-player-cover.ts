import { useQuery } from '@tanstack/react-query';

import { useOffline } from '/@/renderer/features/offline-songs/offline-context';
import {
    offlineSongs,
    offlineSongsKey,
} from '/@/renderer/features/offline-songs/offline-songs-api';
import { Song } from '/@/shared/types/domain-types';

export function usePlayerCover(song: null | Song | undefined) {
    const offline = useOffline();
    const serverId = song?._serverId;
    const songId = song?.id;
    // Queues can outlive the session token in a saved artwork URL.
    const { data: cover } = useQuery({
        enabled: !!offlineSongs && !!serverId && !!songId,
        networkMode: 'always',
        queryFn: () => offlineSongs!.getCoverUrl(serverId!, songId!),
        queryKey: [...offlineSongsKey(serverId ?? ''), 'cover', songId],
        retry: false,
        staleTime: Infinity,
    });
    const remote =
        !offline && !song?.imageUrl?.startsWith('feishin-audio:') ? song?.imageUrl : undefined;
    return { id: offline ? undefined : song?.imageId, imageUrl: cover ?? remote, serverId };
}
