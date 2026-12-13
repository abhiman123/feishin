import type { GetQueueResponse, SaveQueueQuery } from '/@/shared/types/domain-types';

export const heartbeatMs = 30000;

export function createHandoff(
    device: string,
    io: {
        offer: (queue: GetQueueResponse | null) => void;
        playing: () => boolean;
        read: () => Promise<GetQueueResponse>;
        report: (action: boolean) => void;
        resume: (queue: GetQueueResponse) => void;
        snapshot: () => SaveQueueQuery | undefined;
        write: (queue: SaveQueueQuery) => Promise<void>;
    },
) {
    let disposed = false;
    let active = false;
    let overlap = false;
    let pending = false;
    let running = false;
    let offered = '';
    let revision = 0;

    async function sync(accept = false) {
        if (disposed) return;
        if (running && !accept) {
            pending = true;
            return;
        }
        const version = revision;
        const playing = io.playing();
        if (!accept) running = true;
        try {
            const remote = await io.read();
            if (disposed || version !== revision || playing !== io.playing()) return;
            const status = handoffState(remote, device, Date.now());
            const key = JSON.stringify([
                remote.changedBy,
                remote.changed,
                remote.entry[remote.currentIndex]?.id,
                remote.positionMs,
            ]);
            if (accept) {
                if (!playing && status === 'resume' && key === offered) io.resume(remote);
                else io.report(true);
                return;
            }
            if (playing || active) {
                if (status === 'busy') overlap = true;
                const snapshot = io.snapshot();
                if (!overlap && snapshot) {
                    await io.write({
                        ...snapshot,
                        handoffClient: 'Feishin-' + device + (playing ? '-active' : '-paused'),
                    });
                }
                if (version === revision) active = playing;
                return;
            }
            if (status !== 'resume') {
                io.offer(null);
            } else if (!overlap && key !== offered) {
                offered = key;
                io.offer(remote);
            }
        } catch {
            if (!disposed && version === revision) io.report(accept);
        } finally {
            if (!accept) {
                running = false;
                if (pending && !disposed) {
                    pending = false;
                    void sync();
                }
            }
        }
    }

    return {
        accept: () => sync(true),
        change: () => {
            revision++;
            io.offer(null);
            if (io.playing()) {
                active = true;
                overlap = false;
            }
            return sync();
        },
        dispose: () => {
            disposed = true;
            io.offer(null);
        },
        sync,
    };
}

export function handoffState(queue: GetQueueResponse, device: string, now: number) {
    const tag = /^Feishin-([a-z0-9_-]+)-(active|paused)$/i.exec(queue.changedBy);
    const age = now - Date.parse(queue.changed);
    if (!tag || tag[1] === device || !Number.isFinite(age)) return 'ignore';
    if (tag[2] === 'active' && age < heartbeatMs * 3) return 'busy';
    const song = queue.entry[queue.currentIndex];
    if (
        !song ||
        age > 86400000 ||
        age < -60000 ||
        !Number.isFinite(queue.positionMs) ||
        queue.positionMs < 0 ||
        (song.duration > 0 && queue.positionMs >= song.duration)
    )
        return 'ignore';
    return 'resume';
}
