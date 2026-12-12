import { AnimatePresence, motion } from 'motion/react';

import { QueueSong } from '/@/shared/types/domain-types';

interface Props {
    className: string;
    imageUrl?: string;
    mobile: boolean;
    song: null | QueueSong | undefined;
}

export const PlayerBackgroundImage = ({ className, imageUrl, mobile, song }: Props) => {
    const albumUrl =
        imageUrl && !imageUrl.startsWith('feishin-audio:') && song?.id && song.albumId
            ? imageUrl.replace(song.id, song.albumId)
            : imageUrl;
    const backgroundImage =
        albumUrl === imageUrl ? `url("${imageUrl}")` : `url("${albumUrl}"), url("${imageUrl}")`;
    return (
        <AnimatePresence initial={false} mode="sync">
            {imageUrl && (
                <motion.div
                    animate={{ opacity: 1, transition: { duration: 0.4, ease: 'linear' } }}
                    className={className}
                    exit={{ opacity: 0, transition: { duration: 0.8, ease: 'linear' } }}
                    initial={{ opacity: mobile ? 1 : 0 }}
                    key={song?._uniqueId ?? 'none'}
                    style={{ backgroundImage }}
                />
            )}
        </AnimatePresence>
    );
};
