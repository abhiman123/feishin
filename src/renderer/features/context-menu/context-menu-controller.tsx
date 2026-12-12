import type { EventMap } from '/@/renderer/events/events';

import { useLayoutEffect, useRef, useState } from 'react';

import { eventEmitter } from '/@/renderer/events/event-emitter';
import { AlbumArtistContextMenu } from '/@/renderer/features/context-menu/menus/album-artist-context-menu';
import { AlbumContextMenu } from '/@/renderer/features/context-menu/menus/album-context-menu';
import { ArtistContextMenu } from '/@/renderer/features/context-menu/menus/artist-context-menu';
import { FolderContextMenu } from '/@/renderer/features/context-menu/menus/folder-context-menu';
import { GenreContextMenu } from '/@/renderer/features/context-menu/menus/genre-context-menu';
import { PlaylistContextMenu } from '/@/renderer/features/context-menu/menus/playlist-context-menu';
import { PlaylistSongContextMenu } from '/@/renderer/features/context-menu/menus/playlist-song-context-menu';
import { QueueContextMenu } from '/@/renderer/features/context-menu/menus/queue-context-menu';
import { SongContextMenu } from '/@/renderer/features/context-menu/menus/song-context-menu';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import {
    Album,
    AlbumArtist,
    Artist,
    Folder,
    Genre,
    LibraryItem,
    Playlist,
    QueueSong,
    Song,
} from '/@/shared/types/domain-types';

interface ContextMenuControllerProps {
    cmd: ContextMenuCommand;
    event: React.MouseEvent<unknown>;
}

type MenuRequest = EventMap['CONTEXT_MENU_OPEN'];

export const ContextMenuController = {
    call: ({ cmd, event }: ContextMenuControllerProps) => {
        event.preventDefault();
        eventEmitter.emit('CONTEXT_MENU_OPEN', {
            clientX: event.clientX,
            clientY: event.clientY,
            cmd,
        });
    },
};

export const ContextMenuRoot = () => {
    const [menu, setMenu] = useState<(MenuRequest & { key: number }) | null>(null);
    useLayoutEffect(() => {
        const open = (request: MenuRequest) =>
            setMenu((previous) => ({ ...request, key: (previous?.key ?? 0) + 1 }));
        eventEmitter.on('CONTEXT_MENU_OPEN', open);
        return () => eventEmitter.off('CONTEXT_MENU_OPEN', open);
    }, []);
    return menu ? <ActiveMenu key={menu.key} request={menu} /> : null;
};

const ActiveMenu = ({ request }: { request: MenuRequest }) => {
    const { clientX, clientY, cmd } = request;
    const triggerRef = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        triggerRef.current?.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, clientX, clientY }),
        );
    }, [clientX, clientY]);

    return (
        <ContextMenu>
            <ContextMenu.Target>
                <div
                    ref={triggerRef}
                    style={{
                        height: 0,
                        left: 0,
                        pointerEvents: 'none',
                        position: 'absolute',
                        top: 0,
                        userSelect: 'none',
                        width: 0,
                    }}
                />
            </ContextMenu.Target>
            {cmd.type === LibraryItem.QUEUE_SONG && <QueueContextMenu {...cmd} />}
            {cmd.type === LibraryItem.ALBUM && <AlbumContextMenu {...cmd} />}
            {cmd.type === LibraryItem.ALBUM_ARTIST && <AlbumArtistContextMenu {...cmd} />}
            {cmd.type === LibraryItem.ARTIST && <ArtistContextMenu {...cmd} />}
            {cmd.type === LibraryItem.FOLDER && <FolderContextMenu {...cmd} />}
            {cmd.type === LibraryItem.GENRE && <GenreContextMenu {...cmd} />}
            {cmd.type === LibraryItem.PLAYLIST && <PlaylistContextMenu {...cmd} />}
            {cmd.type === LibraryItem.PLAYLIST_SONG && <PlaylistSongContextMenu {...cmd} />}
            {cmd.type === LibraryItem.SONG && <SongContextMenu {...cmd} />}
        </ContextMenu>
    );
};

export type ContextMenuCommand =
    | AlbumArtistContextMenuProps
    | AlbumContextMenuProps
    | ArtistContextMenuProps
    | FolderContextMenuProps
    | GenreContextMenuProps
    | PlaylistContextMenuProps
    | PlaylistSongContextMenuProps
    | QueueSongContextMenuProps
    | SongContextMenuProps;

type AlbumArtistContextMenuProps = {
    items: AlbumArtist[];
    type: LibraryItem.ALBUM_ARTIST;
};

type AlbumContextMenuProps = {
    items: Album[];
    type: LibraryItem.ALBUM;
};

type ArtistContextMenuProps = {
    items: Artist[];
    type: LibraryItem.ARTIST;
};

type FolderContextMenuProps = {
    items: Folder[];
    type: LibraryItem.FOLDER;
};

type GenreContextMenuProps = {
    items: Genre[];
    type: LibraryItem.GENRE;
};

type PlaylistContextMenuProps = {
    items: Playlist[];
    type: LibraryItem.PLAYLIST;
};

type PlaylistSongContextMenuProps = {
    items: Song[];
    type: LibraryItem.PLAYLIST_SONG;
};

type QueueSongContextMenuProps = {
    items: QueueSong[];
    type: LibraryItem.QUEUE_SONG;
};

type SongContextMenuProps = {
    items: Song[];
    type: LibraryItem.SONG;
};
