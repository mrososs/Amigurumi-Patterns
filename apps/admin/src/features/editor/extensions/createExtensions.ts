import type { Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import UniqueID from '@tiptap/extension-unique-id';
import { Placeholder } from '@tiptap/extensions';
import type { MediaRef } from '@amigurumi/contracts';
import { isSafeUrl } from '@amigurumi/article-schema';
import { ID_NODE_TYPES, newBlockId } from '../model/ids.ts';
import { ArticleImage } from './articleImage.ts';
import { Callout } from './callout.ts';
import { Direction } from './direction.ts';
import { ArticleListItem } from './listItem.ts';
import { ArticlePaste } from './paste.ts';
import { Stitch } from './stitch.ts';
import { UniqueBlockIds } from './uniqueBlockIds.ts';

export interface ArticleExtensionOptions {
  getMedia?: (mediaId: string) => MediaRef | undefined;
  placeholder?: string;
}

/** Table cells hold paragraphs only (no lists, callouts or images inside cells). */
const ArticleTableCell = TableCell.extend({ content: 'paragraph+' });
const ArticleTableHeader = TableHeader.extend({ content: 'paragraph+' });

/**
 * The complete editor schema. It is deliberately the shared article schema and nothing more:
 * headings 2-3, paragraphs, lists (paragraphs only), tables (paragraph cells), images by media id, callouts,
 * hard breaks, bold / italic / link / stitch. Everything else StarterKit ships is switched off so the
 * editor cannot produce content the API would reject.
 */
export function createArticleExtensions(options: ArticleExtensionOptions = {}): Extensions {
  const getMedia = options.getMedia ?? (() => undefined);
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      blockquote: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      // Replaced by `ArticleListItem` (paragraphs only, no nesting).
      listItem: false,
      listKeymap: false,
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: true,
        defaultProtocol: 'https',
        protocols: ['mailto', 'tel'],
        isAllowedUri: (url) => typeof url === 'string' && isSafeUrl(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
    ArticleListItem,
    Table.configure({ resizable: false }),
    TableRow,
    ArticleTableCell,
    ArticleTableHeader,
    ArticleImage.configure({ getMedia }),
    Callout,
    Stitch,
    Direction,
    ArticlePaste,
    UniqueID.configure({
      attributeName: 'id',
      types: [...ID_NODE_TYPES],
      generateID: () => newBlockId(),
    }),
    UniqueBlockIds,
    Placeholder.configure({ placeholder: options.placeholder ?? '' }),
  ];
}
