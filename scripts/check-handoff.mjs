import assert from 'node:assert/strict';
import {
    createHandoff,
    handoffState,
    heartbeatMs,
} from '../src/renderer/features/player/hooks/playback-handoff.ts';

let queue = { changed: '', changedBy: '', entry: [], currentIndex: 0, positionMs: 0 };
function device(id) {
    const state = { playing: false, position: 0, writes: 0, resumes: 0, offer: null, errors: 0 };
    const sync = createHandoff(id, {
        read: async () => queue,
        write: async ({ songs, positionMs, currentIndex, handoffClient }) => {
            state.writes++;
            queue = {
                changed: new Date().toISOString(),
                changedBy: handoffClient,
                entry: songs.map((id) => ({ id, duration: 216000 })),
                positionMs,
                currentIndex,
            };
        },
        snapshot: () => ({
            songs: ['one', 'two', 'one'],
            currentIndex: 2,
            positionMs: state.position,
        }),
        playing: () => state.playing,
        offer: (offer) => (state.offer = offer),
        resume: (q) => {
            state.position = q.positionMs;
            state.resumes++;
        },
        report: () => state.errors++,
    });
    return {
        state,
        ...sync,
        async play(playing) {
            state.playing = playing;
            await sync.change();
        },
    };
}
const desktop = device('desktop');
const laptop = device('laptop');
await desktop.play(true);
await laptop.change();
assert.equal(laptop.state.offer, null);
assert.equal(handoffState(queue, 'laptop', Date.now() + heartbeatMs * 4), 'resume');
desktop.state.position = 83456;
await desktop.play(false);
await laptop.sync();
assert.equal(laptop.state.offer.currentIndex, 2);
assert.equal(laptop.state.offer.positionMs, 83456);
assert.equal(laptop.state.resumes, 0);
await laptop.accept();
assert.equal(laptop.state.position, 83456);
await desktop.sync();
assert.equal(desktop.state.offer, null);
await desktop.play(true);
await laptop.accept();
assert.equal(laptop.state.resumes, 1);
assert.equal(laptop.state.errors, 1);
await laptop.play(true);
await laptop.sync();
await desktop.play(false);
await laptop.play(false);
await laptop.sync();
assert.equal(laptop.state.offer, null);
assert.equal(laptop.state.writes, 0);
assert.equal(laptop.state.resumes, 1);
assert.equal(handoffState({ ...queue, changedBy: 'other player' }, 'laptop', Date.now()), 'ignore');
assert.equal(handoffState({ ...queue, entry: [] }, 'laptop', Date.now()), 'ignore');
assert.equal(handoffState(queue, 'laptop', Date.now() + 86401000), 'ignore');
let release;
const delayed = createHandoff('other', {
    read: () => new Promise((resolve) => (release = resolve)),
    playing: () => false,
    offer: (q) => assert.equal(q, null),
    report: () => assert.fail(),
});
const read = delayed.sync();
delayed.dispose();
release(queue);
await read;
console.log('Handoff checks passed');
