import type { Component } from 'vue';
import {
  ALargeSmall,
  Bell,
  Bookmark,
  CalendarClock,
  ChevronRight,
  Clock,
  Compass,
  Headphones,
  Heart,
  Highlighter,
  House,
  Image,
  LibraryBig,
  List,
  LockKeyhole,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SkipForward,
  StickyNote,
  Trash2,
  UserRound,
  X,
} from '@lucide/vue';

export interface IconEntry {
  /** Lucide kebab-case name, as printed on board S01d. */
  name: string;
  component: Component;
  /** Directional icons mirror in RTL ("Arrows mirror in RTL" on the board). */
  directional?: boolean;
}

/** The icon set used by the product (board S01d, docs/design/DESIGN-REFERENCE.md). No other icons, no emoji. */
export const ICONS: readonly IconEntry[] = [
  { name: 'house', component: House },
  { name: 'compass', component: Compass },
  { name: 'library-big', component: LibraryBig },
  { name: 'user-round', component: UserRound },
  { name: 'search', component: Search },
  { name: 'bookmark', component: Bookmark },
  { name: 'headphones', component: Headphones },
  { name: 'highlighter', component: Highlighter },
  { name: 'sticky-note', component: StickyNote },
  { name: 'list', component: List },
  { name: 'a-large-small', component: ALargeSmall },
  { name: 'bell', component: Bell },
  { name: 'settings', component: Settings },
  { name: 'heart', component: Heart },
  { name: 'share-2', component: Share2 },
  { name: 'lock-keyhole', component: LockKeyhole },
  { name: 'clock', component: Clock },
  { name: 'calendar-clock', component: CalendarClock },
  { name: 'chevron-right', component: ChevronRight, directional: true },
  { name: 'x', component: X },
  { name: 'plus', component: Plus },
  { name: 'trash-2', component: Trash2 },
  { name: 'pencil', component: Pencil },
  { name: 'image', component: Image },
  { name: 'play', component: Play },
  { name: 'pause', component: Pause },
  { name: 'skip-forward', component: SkipForward, directional: true },
  { name: 'rotate-ccw', component: RotateCcw },
];
