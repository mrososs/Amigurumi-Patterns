import { Extension, combineTransactionSteps } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { BlockIdSchema } from '@amigurumi/article-schema';
import { ID_NODE_TYPES, newBlockId } from '../model/ids.ts';

const IDENTIFIED = new Set<string>(ID_NODE_TYPES);

interface IdentifiedNode {
  id: unknown;
  pos: number;
}

function collect(doc: ProseNode): IdentifiedNode[] {
  const found: IdentifiedNode[] = [];
  doc.descendants((node, pos) => {
    if (IDENTIFIED.has(node.type.name)) found.push({ id: node.attrs.id, pos });
  });
  return found;
}

/**
 * Safety net next to Tiptap's `UniqueID`: that extension only compares ids inside the changed range, so a block
 * copied or pasted with the id of a block elsewhere in the document would keep the duplicate.
 *
 * After every document change this makes ids unique: the block that already carried an id before the change
 * (found by mapping the old position forward) keeps it, every other holder gets a fresh id. Ids that do not
 * match the schema pattern are replaced too. An id is therefore never reassigned by editing, only by copying.
 */
export const UniqueBlockIds = Extension.create({
  name: 'uniqueBlockIds',
  priority: 100,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('uniqueBlockIds'),
        appendTransaction: (transactions, oldState, newState) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;

          const holders = new Map<string, number[]>();
          const invalid: number[] = [];
          for (const { id, pos } of collect(newState.doc)) {
            if (typeof id !== 'string' || !BlockIdSchema.safeParse(id).success) {
              invalid.push(pos);
              continue;
            }
            const list = holders.get(id);
            if (list) list.push(pos);
            else holders.set(id, [pos]);
          }
          const duplicated = [...holders.entries()].filter(([, positions]) => positions.length > 1);
          if (invalid.length === 0 && duplicated.length === 0) return null;

          const mapping = combineTransactionSteps(oldState.doc, [...transactions]).mapping;
          const survivors = new Map<string, number>();
          if (duplicated.length > 0) {
            for (const { id, pos } of collect(oldState.doc)) {
              if (typeof id !== 'string' || !holders.has(id)) continue;
              const mapped = mapping.mapResult(pos, 1);
              if (!mapped.deleted) survivors.set(id, mapped.pos);
            }
          }

          const tr = newState.tr;
          const regenerate = (pos: number) => {
            const node = tr.doc.nodeAt(pos);
            if (node) tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: newBlockId() });
          };
          for (const pos of invalid) regenerate(pos);
          for (const [id, positions] of duplicated) {
            const owner = survivors.get(id);
            const keep = positions.includes(owner ?? -1) ? owner : positions[0];
            for (const pos of positions) if (pos !== keep) regenerate(pos);
          }
          if (!tr.steps.length) return null;
          tr.setMeta('addToHistory', false);
          return tr;
        },
      }),
    ];
  },
});
