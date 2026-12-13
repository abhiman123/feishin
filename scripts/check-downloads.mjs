import assert from 'node:assert/strict';

import {
    getAvailablePlaylists,
    missingDownloads,
    playlistRemovalIds,
    resolveOfflineTracks,
    sortDownloads,
    startDownload,
    useDownloadJobs,
} from '../src/renderer/features/offline-songs/downloads.store.ts';

const playlist = { id: '1', name: 'Mix', serverId: 'a', songIds: ['2', '1', '3', '2'] };
const songs = [{ id: '1' }, { id: '2' }];
const result = getAvailablePlaylists([playlist, { ...playlist, serverId: 'b' }], 'a', songs);

assert.deepEqual(result, [{ ...playlist, tracks: [songs[1], songs[0], songs[1]] }]);
assert.deepEqual(getAvailablePlaylists([playlist], 'a', []), []);

const tracks = playlist.songIds.map((id) => ({ id, name: 'Song ' + id }));
const { playable, rows } = resolveOfflineTracks(
    tracks,
    new Map(songs.map((song) => [song.id, song])),
);
assert.deepEqual(
    rows.map(({ track }) => track),
    tracks,
);
assert.equal(rows[2].song, undefined);
assert.deepEqual(playable, [songs[1], songs[0], songs[1]]);
assert.deepEqual(resolveOfflineTracks(tracks, new Map()).playable, []);

const selection = [
    playlist,
    { ...playlist, id: 'other', songIds: ['1', '4'] },
    { ...playlist, serverId: 'b', songIds: ['3', '5'] },
];
assert.deepEqual(playlistRemovalIds(selection, 'a', ['1'], ['2']), ['3']);
assert.deepEqual(playlistRemovalIds(selection, 'a', ['1', 'other'], []), ['2', '1', '3', '4']);
assert.deepEqual(playlistRemovalIds(selection, 'b', ['1'], []), ['3', '5']);
assert.deepEqual(playlistRemovalIds(selection, 'a', [], []), []);

const library = [
    {
        _serverId: 'a',
        album: 'A',
        artistName: 'B',
        downloadedAt: 100,
        duration: 6000,
        id: '1',
        name: 'Song 10',
        size: 1024,
    },
    {
        _serverId: 'a',
        album: 'B',
        artistName: 'A',
        downloadedAt: 50,
        duration: 8000,
        id: '2',
        name: 'Song 2',
        size: 512,
    },
];
for (const [key, first] of Object.entries({
    album: '1',
    artistName: '2',
    downloadedAt: '2',
    duration: '1',
    name: '2',
    size: '2',
})) {
    assert.equal(sortDownloads(library, key, false)[0].id, first);
    assert.equal(sortDownloads(library, key, true)[1].id, first);
}
assert.equal(library[0].id, '1');
assert.deepEqual(missingDownloads(library, library, 'a'), []);
assert.deepEqual(missingDownloads([...library, library[1]], [library[1]], 'a'), [library[0]]);
assert.deepEqual(missingDownloads(library, library, 'b'), library);
const first = startDownload('job1', 'a', 'Mix');
const second = startDownload('job2', 'a', 'Other');
first.update(3, 6, 1);
second.update(1, 2, 0);
assert.deepEqual(
    useDownloadJobs.getState().map(({ failed, saved, total }) => [saved, total, failed]),
    [
        [3, 6, 1],
        [1, 2, 0],
    ],
);
first.finish();
assert.equal(useDownloadJobs.getState()[0].id, 'job2');
second.finish();
assert.equal(useDownloadJobs.getState().length, 0);
