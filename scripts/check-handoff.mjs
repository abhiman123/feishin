import assert from 'node:assert/strict';

import {
    createHandoff,
    handoffState,
    heartbeatMs,
} from '../src/renderer/features/player/hooks/playback-handoff.ts';

let queue = { changed: '', changedBy: '', currentIndex: 0, entry: [], positionMs: 0 };
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- plain JavaScript test fixture
function device(id) {
    const state = { errors: 0, offer: null, playing: false, position: 0, resumes: 0, writes: 0 };
    const sync = createHandoff(id, {
        offer: (offer) => (state.offer = offer),
        playing: () => state.playing,
        read: async () => queue,
        report: () => state.errors++,
        resume: (q) => {
            state.position = q.positionMs;
            state.resumes++;
        },
        snapshot: () => ({
            currentIndex: 2,
            positionMs: state.position,
            songs: ['one', 'two', 'one'],
        }),
        write: async ({ currentIndex, handoffClient, positionMs, songs }) => {
            state.writes++;
            queue = {
                changed: new Date().toISOString(),
                changedBy: handoffClient,
                currentIndex,
                entry: songs.map((id) => ({ duration: 216000, id })),
                positionMs,
            };
        },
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
    offer: (q) => assert.equal(q, null),
    playing: () => false,
    read: () => new Promise((resolve) => (release = resolve)),
    report: () => assert.fail(),
});
const read = delayed.sync();
delayed.dispose();
release(queue);
await read;
console.log('Handoff checks passed');
