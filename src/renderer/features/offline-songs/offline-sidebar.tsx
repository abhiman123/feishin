import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { generatePath, NavLink } from 'react-router';

import styles from '../sidebar/components/sidebar-playlist-list.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { useCachedPlaylists } from '/@/renderer/features/offline-songs/playlist-cache';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId, useSidebarPlaylistMode } from '/@/renderer/store';
import { formatDurationString } from '/@/renderer/utils/format';
import { Accordion } from '/@/shared/components/accordion/accordion';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem } from '/@/shared/types/domain-types';

export const OfflineSidebar = ({ collapsed = false }: { collapsed?: boolean }) => {
    const { t } = useTranslation();
    const { data } = useCachedPlaylists(useCurrentServerId());
    const compact = useSidebarPlaylistMode() === 'compact' && !collapsed;
    const rows = data?.map(({ duration, id, name, songCount }) => (
        <NavLink
            className={clsx(
                styles.row,
                collapsed && styles.rowIconOnly,
                compact && styles.rowCompact,
            )}
            key={id}
            title={name}
            to={generatePath(AppRoute.PLAYLISTS_DETAIL_SONGS, { playlistId: id })}
        >
            {({ isActive }) =>
                compact ? (
                    <Text
                        className={clsx(styles.compactName, isActive && styles.nameActive)}
                        fw={500}
                    >
                        {name}
                    </Text>
                ) : (
                    <div
                        className={
                            collapsed
                                ? clsx(styles.iconOnlyImage, isActive && styles.iconOnlyImageActive)
                                : styles.rowGroup
                        }
                    >
                        <ItemImage
                            containerClassName={styles.imageContainer}
                            itemType={LibraryItem.PLAYLIST}
                        />
                        {!collapsed && (
                            <div className={styles.metadata}>
                                <Text
                                    className={clsx(styles.name, isActive && styles.nameActive)}
                                    fw={500}
                                >
                                    {name}
                                </Text>
                                <div className={styles.metadataGroup}>
                                    <div className={styles.metadataGroupItem}>
                                        <Icon color="muted" icon="itemSong" size="sm" />
                                        <Text isMuted size="sm">
                                            {songCount ?? 0}
                                        </Text>
                                    </div>
                                    {duration != null && (
                                        <div className={styles.metadataGroupItem}>
                                            <Icon color="muted" icon="duration" size="sm" />
                                            <Text isMuted size="sm">
                                                {formatDurationString(duration)}
                                            </Text>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )
            }
        </NavLink>
    ));
    if (collapsed) return <div className={styles.collapsedList}>{rows}</div>;
    return (
        <Accordion.Item value="playlists">
            <Accordion.Control>
                <Text fw={500}>{t('page.sidebar.playlists')}</Text>
            </Accordion.Control>
            <Accordion.Panel>{rows}</Accordion.Panel>
        </Accordion.Item>
    );
};
