import type { Song } from '/@/shared/types/domain-types';

import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

export const formats = [
    { bitrate: 96, format: 'opus' },
    { bitrate: 128, format: 'mp3' },
    { bitrate: 192, format: 'mp3' },
    { bitrate: 320, format: 'mp3' },
];

export type DownloadedPlaylist = {
    id: string;
    name: string;
    serverId: string;
    songIds: string[];
};

export const useDownloads = createWithEqualityFn(
    persist(
        () => ({
            covers: false,
            descending: false,
            direct: {} as Record<string, string[]>,
            format: 'original',
            lyrics: false,
            playlists: [] as DownloadedPlaylist[],
            sortBy: 'artistName' as DownloadSort,
        }),
        { name: 'feishin-downloads' },
    ),
);

export type DownloadSort = 'album' | 'artistName' | 'downloadedAt' | 'duration' | 'name' | 'size';

export function getAvailablePlaylists(
    playlists: DownloadedPlaylist[],
    serverId: string,
    songs: Song[],
) {
    const byId = new Map(songs.map((song) => [song.id, song]));
    return playlists
        .filter((entry) => entry.serverId === serverId)
        .map((entry) => ({
            ...entry,
            tracks: entry.songIds.map((id) => byId.get(id)).filter((song) => song !== undefined),
        }))
        .filter((entry) => entry.tracks.length);
}

export function playlistRemovalIds(
    playlists: DownloadedPlaylist[],
    serverId: string,
    selected: string[],
    direct: string[],
) {
    const targets = new Set<string>();
    const keep = new Set(direct);
    for (const playlist of playlists) {
        if (playlist.serverId !== serverId) continue;
        const destination = selected.includes(playlist.id) ? targets : keep;
        for (const id of playlist.songIds) destination.add(id);
    }
    return [...targets].filter((id) => !keep.has(id));
}

export function resolveOfflineTracks<T extends Pick<Song, 'id'>>(
    tracks: T[],
    songs: Map<string, Song>,
) {
    const rows = tracks.map((track) => ({ song: songs.get(track.id), track }));
    return {
        playable: rows.map(({ song }) => song).filter((song) => song !== undefined),
        rows,
    };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

type DownloadJob = {
    failed: number;
    id: string;
    label: string;
    saved: number;
    serverId: string;
    total: number;
};

export function sortDownloads(songs: Song[], sortBy: DownloadSort, descending: boolean) {
    return [...songs].sort((a, b) => {
        const primary =
            sortBy === 'album' || sortBy === 'artistName' || sortBy === 'name'
                ? collator.compare(a[sortBy] ?? '', b[sortBy] ?? '')
                : (a[sortBy] ?? 0) - (b[sortBy] ?? 0);
        return (
            (descending ? -primary : primary) ||
            collator.compare(a.artistName, b.artistName) ||
            collator.compare(a.album ?? '', b.album ?? '') ||
            a.discNumber - b.discNumber ||
            a.trackNumber - b.trackNumber ||
            collator.compare(a.name, b.name)
        );
    });
}

// Active jobs only live for the current renderer session.
export const useDownloadJobs = createWithEqualityFn<DownloadJob[]>(() => []);

export function missingDownloads(songs: Song[], local: Song[], serverId: string) {
    const saved = new Set(local.map((song) => song.id));
    return songs.filter((song) => song._serverId !== serverId || !saved.has(song.id));
}

export function startDownload(id: string, serverId: string, label: string) {
    useDownloadJobs.setState(
        (jobs) => [...jobs, { failed: 0, id, label, saved: 0, serverId, total: 0 }],
        true,
    );
    return {
        finish: () => useDownloadJobs.setState((jobs) => jobs.filter((job) => job.id !== id), true),
        update: (saved: number, total: number, failed: number) =>
            useDownloadJobs.setState(
                (jobs) =>
                    jobs.map((job) => (job.id === id ? { ...job, failed, saved, total } : job)),
                true,
            ),
    };
}
