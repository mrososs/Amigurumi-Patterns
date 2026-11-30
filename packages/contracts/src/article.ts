import {
  AnchorSchema,
  ArticleDocumentSchema,
  BlockNodeSchema,
  InlineNodeSchema,
  ParagraphNodeSchema,
} from '@amigurumi/article-schema';
import { named } from './common.ts';

/**
 * The article schemas live in @amigurumi/article-schema (no OpenAPI knowledge there).
 * Registering them here makes them named components, so openapi.yaml references them instead of inlining.
 */
named('ArticleDocument', ArticleDocumentSchema);
named('ArticleBlockNode', BlockNodeSchema);
named('ArticleParagraphNode', ParagraphNodeSchema);
named('ArticleInlineNode', InlineNodeSchema);
named('Anchor', AnchorSchema);

export {
  AnchorSchema,
  ArticleDocumentSchema,
  type Anchor,
  type ArticleDocument,
} from '@amigurumi/article-schema';
