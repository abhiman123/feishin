import { useMutation, useQuery } from '@tanstack/react-query';
import formatDuration from 'format-duration';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { PageHeader } from '/@/renderer/components/page-header/page-header';
import {
    DownloadSort,
    formats,
    getAvailablePlaylists,
    sortDownloads,
    useDownloadJobs,
    useDownloads,
} from '/@/renderer/features/offline-songs/downloads.store';
import {
    offlineSongs,
    offlineSongsKey,
} from '/@/renderer/features/offline-songs/offline-songs-api';
import {
    confirmDownloadRemoval,
    removeDownloads,
} from '/@/renderer/features/offline-songs/remove-downloads';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { SettingsOptions } from '/@/renderer/features/settings/components/settings-option';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { useCurrentServerId, usePlaybackType } from '/@/renderer/store';
import { formatSizeString } from '/@/renderer/utils/format';
import { logger } from '/@/renderer/utils/logger';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Divider } from '/@/shared/components/divider/divider';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Progress } from '/@/shared/components/progress/progress';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { Select } from '/@/shared/components/select/select';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Play, PlayerType } from '/@/shared/types/types';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const DownloadProgress = ({ serverId }: { serverId: string }) => {
    const { t } = useTranslation();
    const jobs = useDownloadJobs().filter((job) => job.serverId === serverId);
    return jobs.map(({ failed, id, label, saved, total }) => (
        <Stack gap="xs" key={id}>
            <Group justify="space-between">
                <Text fw={500}>{label}</Text>
                <Text role="status" size="sm">
                    {total
                        ? t('page.offlineSongs.playlistCount', { saved, total })
                        : t('page.offlineSongs.preparing')}
                    {failed > 0 && ' · ' + t('page.offlineSongs.failed', { count: failed })}
                </Text>
            </Group>
            <Progress
                aria-label={label}
                size="sm"
                value={total ? (100 * (saved + failed)) / total : 0}
            />
        </Stack>
    ));
};

const OfflineSongsRoute = () => {
    const { t } = useTranslation();
    const { covers, descending, format, lyrics, playlists, sortBy } = useDownloads();
    const player = usePlayer();
    const playbackType = usePlaybackType();
    const serverId = useCurrentServerId();

    const downloading = useDownloadJobs((jobs) => jobs.some((job) => job.serverId === serverId));
    const { data, isError, isLoading, refetch } = useQuery({
        enabled: !!offlineSongs && !!serverId,
        networkMode: 'always',
        queryFn: () => offlineSongs!.list(serverId),
        queryKey: offlineSongsKey(serverId),
        refetchInterval: downloading ? 5000 : false,
        retry: false,
    });
    const remove = useMutation({
        mutationFn: (song: { _serverId: string; id: string }) =>
            removeDownloads(song._serverId, { songIds: [song.id] }),
        networkMode: 'always',
        onError: (error) => {
            logger.warn('Could not remove offline song', { error });
            toast.error({ message: t('page.offlineSongs.removeError') });
        },
        retry: false,
    });

    const songs = useMemo(
        () => sortDownloads(data ?? [], sortBy, descending),
        [data, sortBy, descending],
    );
    const availablePlaylists = useMemo(() => {
        return getAvailablePlaylists(playlists, serverId, songs);
    }, [playlists, serverId, songs]);
    const canPlay = playbackType === PlayerType.WEB || playbackType === PlayerType.LOCAL;

    return (
        <AnimatedPage>
            <PageHeader />
            <ScrollArea style={{ height: '100%' }}>
                <Stack gap="md" p="md">
                    <Group justify="space-between">
                        <Text component="h1" fw={700} size="xl">
                            {t('page.offlineSongs.title')}
                        </Text>
                        <Button
                            disabled={!songs.length || remove.isPending || downloading}
                            leftSection={<Icon icon="delete" />}
                            onClick={() => confirmDownloadRemoval(serverId, 'all')}
                            variant="subtle"
                        >
                            {t('page.offlineSongs.removeAll')}
                        </Button>
                    </Group>
                    <DownloadProgress serverId={serverId} />
                    <TextTitle fw={600} order={4}>
                        {t('page.offlineSongs.settings')}
                    </TextTitle>
                    <Stack gap="lg">
                        <SettingsOptions
                            control={
                                <Select
                                    aria-label={t('page.offlineSongs.codec')}
                                    data={[
                                        {
                                            label: t('page.offlineSongs.original'),
                                            value: 'original',
                                        },
                                        ...formats.map(({ bitrate, format }) => ({
                                            label: t('page.offlineSongs.capacity', {
                                                bitrate,
                                                format: format.toUpperCase(),
                                                songs: Math.floor(8_000_000 / (bitrate * 240)),
                                            }),
                                            value: format + bitrate,
                                        })),
                                    ]}
                                    maxWidth="43vw"
                                    onChange={(value) =>
                                        useDownloads.setState({ format: value ?? 'original' })
                                    }
                                    value={format}
                                    width={310}
                                />
                            }
                            description={t('page.offlineSongs.estimate')}
                            title={t('page.offlineSongs.codec')}
                        />
                        {(['covers', 'lyrics'] as const).map((key) => (
                            <SettingsOptions
                                control={
                                    <Switch
                                        aria-label={t(`page.offlineSongs.${key}`)}
                                        checked={key === 'covers' ? covers : lyrics}
                                        onChange={(event) =>
                                            useDownloads.setState({
                                                [key]: event.currentTarget.checked,
                                            })
                                        }
                                    />
                                }
                                description={t('page.offlineSongs.lyricsHint')}
                                key={key}
                                showDescription={key === 'lyrics'}
                                title={t(`page.offlineSongs.${key}`)}
                            />
                        ))}
                    </Stack>
                    <Divider />
                    <TextTitle fw={600} order={4}>
                        {t('page.offlineSongs.playlists')}
                    </TextTitle>
                    {!isLoading && !isError && !availablePlaylists.length && (
                        <Text c="dimmed" size="sm">
                            {t('page.offlineSongs.noPlaylists')}
                        </Text>
                    )}
                    {availablePlaylists.map(({ id, name, songIds, tracks }) => (
                        <Group justify="space-between" key={id}>
                            <Group>
                                <Icon icon="playlist" />
                                <Stack gap={0}>
                                    <Text fw={500}>{name}</Text>
                                    <Text c="dimmed" size="sm">
                                        {t('page.offlineSongs.playlistCount', {
                                            saved: tracks.length,
                                            total: songIds.length,
                                        })}
                                    </Text>
                                </Stack>
                            </Group>
                            <Group gap="xs">
                                <Button
                                    aria-label={t('page.offlineSongs.playSong', { song: name })}
                                    disabled={!canPlay}
                                    onClick={() => player.addToQueueByData(tracks, Play.NOW)}
                                    size="xs"
                                    variant="subtle"
                                >
                                    {t('player.play')}
                                </Button>
                                <Button
                                    aria-label={t('page.offlineSongs.removePlaylist') + ' ' + name}
                                    onClick={() => confirmDownloadRemoval(serverId, [id])}
                                    size="xs"
                                    variant="subtle"
                                >
                                    Remove
                                </Button>
                            </Group>
                        </Group>
                    ))}
                    <Divider />
                    <Group justify="space-between">
                        <TextTitle fw={600} order={4}>
                            {t('page.offlineSongs.songs')} ({songs.length})
                        </TextTitle>
                        <Group gap="xs">
                            <Select
                                aria-label={t('common.sort')}
                                data={[
                                    { label: t('common.name'), value: 'name' },
                                    {
                                        label: t('entity.artist', { count: 1 }),
                                        value: 'artistName',
                                    },
                                    { label: t('entity.album', { count: 1 }), value: 'album' },
                                    { label: t('common.duration'), value: 'duration' },
                                    {
                                        label: t('page.offlineSongs.downloadedAt'),
                                        value: 'downloadedAt',
                                    },
                                    { label: t('common.size'), value: 'size' },
                                ]}
                                onChange={(value) => {
                                    if (value)
                                        useDownloads.setState({
                                            descending:
                                                value === 'downloadedAt' || value === 'size',
                                            sortBy: value as DownloadSort,
                                        });
                                }}
                                value={sortBy}
                                width={180}
                            />
                            <ActionIcon
                                aria-label={t('common.sortOrder')}
                                icon={descending ? 'sortDesc' : 'sortAsc'}
                                onClick={() => useDownloads.setState({ descending: !descending })}
                                tooltip={{
                                    label: descending
                                        ? t('common.descending')
                                        : t('common.ascending'),
                                }}
                                variant="subtle"
                            />
                            <Button
                                disabled={!canPlay || songs.length === 0}
                                leftSection={<Icon icon="mediaPlay" />}
                                onClick={() => player.addToQueueByData(songs, Play.NOW)}
                            >
                                {t('page.offlineSongs.playAll')}
                            </Button>
                        </Group>
                    </Group>
                    {!canPlay && (
                        <Text c="dimmed">{t('page.offlineSongs.localPlayerRequired')}</Text>
                    )}
                    {isLoading && <Spinner />}
                    {isError && (
                        <Group>
                            <Text role="alert">{t('page.offlineSongs.listError')}</Text>
                            <Button onClick={() => void refetch()} variant="subtle">
                                {t('common.retry')}
                            </Button>
                        </Group>
                    )}
                    {!isLoading && !isError && songs.length === 0 && (
                        <Text c="dimmed">{t('page.offlineSongs.empty')}</Text>
                    )}
                    {songs.map((song) => (
                        <Stack gap="sm" key={song.id}>
                            <Divider />
                            <Group justify="space-between">
                                <Group>
                                    {song.imageUrl && (
                                        <ItemImage
                                            explicitStatus={song.explicitStatus}
                                            imageContainerProps={{
                                                style: { height: 44, width: 44 },
                                            }}
                                            itemType={song._itemType}
                                            src={song.imageUrl}
                                        />
                                    )}
                                    <Stack gap={0}>
                                        <Text fw={500}>{song.name}</Text>
                                        <Text c="dimmed" size="sm">
                                            {[song.artistName, song.album]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </Text>
                                    </Stack>
                                </Group>
                                <Group gap="xs">
                                    <Text c="dimmed" size="sm">
                                        {[
                                            formatDuration(song.duration),
                                            formatSizeString(song.size),
                                            song.downloadedAt &&
                                                dateFormat.format(song.downloadedAt),
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </Text>
                                    <Button
                                        aria-label={t('page.offlineSongs.playSong', {
                                            song: song.name,
                                        })}
                                        disabled={!canPlay}
                                        onClick={() => player.addToQueueByData([song], Play.NOW)}
                                        size="xs"
                                        variant="subtle"
                                    >
                                        {t('player.play')}
                                    </Button>
                                    <Button
                                        aria-label={t('page.offlineSongs.removeSong', {
                                            song: song.name,
                                        })}
                                        disabled={remove.isPending}
                                        onClick={() => remove.mutate(song)}
                                        size="xs"
                                        variant="subtle"
                                    >
                                        Remove
                                    </Button>
                                </Group>
                            </Group>
                        </Stack>
                    ))}
                </Stack>
            </ScrollArea>
        </AnimatedPage>
    );
};

export default OfflineSongsRoute;
