import type { Feather } from '@expo/vector-icons';
import type { ComponentType } from 'react';

import { colors } from '@/theme';
import { BookmarksBlock } from './BookmarksBlock';
import { ExpensesBlock } from './ExpensesBlock';
import { NotesBlock } from './NotesBlock';
import { TasksBlock } from './TasksBlock';

export type BlockDef = {
  key: string;
  /** Short label shown on the dock pill. */
  title: string;
  /** One line for the dock's hold menu. */
  blurb: string;
  icon: React.ComponentProps<typeof Feather>['name'];
  Component: ComponentType;
  /** Where the dock's + button goes while this block is on screen. */
  addRoute: '/add-expense' | '/add-task' | '/add-bookmark' | '/add-note';
  addLabel: string;
  /** The same in the menu you get by holding the + ("Add": "Expense"). */
  addName: string;
  /** Theme tint for this section’s icon in the navigation menu. */
  menuTint: string;
};

/**
 * The home screen is a vertical stack of full-screen "blocks" (sheets).
 * Slide across the dock to switch sections, or hold it to jump to any block.
 * Add a new block here.
 */
export const BLOCKS: BlockDef[] = [
  {
    key: 'money',
    title: 'Money',
    blurb: 'Budget, places and spending',
    icon: 'credit-card',
    Component: ExpensesBlock,
    addRoute: '/add-expense',
    addLabel: 'Add expense',
    addName: 'Expense',
    get menuTint() {
      return colors.ground;
    },
  },
  {
    key: 'tasks',
    title: 'Tasks',
    blurb: 'Your day, one tick at a time',
    icon: 'check-circle',
    Component: TasksBlock,
    addRoute: '/add-task',
    addLabel: 'Add task',
    addName: 'Task',
    get menuTint() {
      return colors.groundTasks;
    },
  },
  {
    key: 'bookmarks',
    title: 'Bookmarks',
    blurb: 'Links, sorted into collections',
    icon: 'bookmark',
    Component: BookmarksBlock,
    addRoute: '/add-bookmark',
    addLabel: 'Add bookmark',
    addName: 'Link',
    get menuTint() {
      return colors.groundBookmarks;
    },
  },
  {
    key: 'notes',
    title: 'Notes',
    blurb: 'Folders, tags, quick thoughts',
    icon: 'edit-3',
    Component: NotesBlock,
    addRoute: '/add-note',
    addLabel: 'New note',
    addName: 'Note',
    get menuTint() {
      return colors.groundNotes;
    },
  },
];
