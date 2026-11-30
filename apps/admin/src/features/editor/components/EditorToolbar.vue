<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { Editor } from '@tiptap/vue-3';
import { useI18n } from 'vue-i18n';
import {
  Bold,
  Brackets,
  Heading2,
  Heading3,
  Image,
  Info,
  Italic,
  Languages,
  Lightbulb,
  Link,
  List,
  ListOrdered,
  Pilcrow,
  Plus,
  Redo2,
  Table,
  TriangleAlert,
  Undo2,
  WandSparkles,
} from '@lucide/vue';
import { SHORTCUTS, formatShortcut } from '../model/shortcuts.ts';
import { useRovingToolbar } from '../composables/useRovingToolbar.ts';
import { CALLOUT_VARIANTS, type CalloutVariant } from '../extensions/callout.ts';
import ToolbarButton from './ToolbarButton.vue';
import ToolbarMenu, { type MenuItem } from './ToolbarMenu.vue';

const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ link: []; image: [] }>();
const { t } = useI18n();

const root = ref<HTMLElement | null>(null);
useRovingToolbar(root);

/** Bumped on every transaction so `isActive` / `can` are re-read (the editor itself is not reactive). */
const tick = ref(0);
const bump = () => {
  tick.value += 1;
};
props.editor.on('transaction', bump);
onBeforeUnmount(() => props.editor.off('transaction', bump));

function read<T>(fn: (editor: Editor) => T): T {
  void tick.value;
  return fn(props.editor);
}

const keys = (name: keyof typeof SHORTCUTS) => formatShortcut(SHORTCUTS[name]);
const chain = () => props.editor.chain().focus();

const activeBlock = computed(() =>
  read((e) =>
    e.isActive('heading', { level: 2 }) ? 'h2' : e.isActive('heading', { level: 3 }) ? 'h3' : 'p',
  ),
);

const blockItems = computed<MenuItem[]>(() => [
  {
    id: 'p',
    label: t('adminEditor.toolbar.paragraph'),
    icon: Pilcrow,
    pressed: activeBlock.value === 'p',
    shortcut: keys('paragraph'),
  },
  {
    id: 'h2',
    label: t('adminEditor.toolbar.heading2'),
    icon: Heading2,
    pressed: activeBlock.value === 'h2',
    disabled: !read((e) => e.can().setHeading({ level: 2 })),
    shortcut: keys('heading2'),
  },
  {
    id: 'h3',
    label: t('adminEditor.toolbar.heading3'),
    icon: Heading3,
    pressed: activeBlock.value === 'h3',
    disabled: !read((e) => e.can().setHeading({ level: 3 })),
    shortcut: keys('heading3'),
  },
]);
const blockText = computed(
  () => blockItems.value.find((item) => item.pressed)?.label ?? t('adminEditor.toolbar.paragraph'),
);

function applyBlock(id: string) {
  if (id === 'p') chain().setParagraph().run();
  else
    chain()
      .setHeading({ level: id === 'h2' ? 2 : 3 })
      .run();
}

const inTable = computed(() => read((e) => e.isActive('table')));
const tableItems = computed<MenuItem[]>(() => {
  const inside = inTable.value;
  return [
    { id: 'insert', label: t('adminEditor.table.insert'), disabled: inside },
    { id: 'rowAfter', label: t('adminEditor.table.rowAfter'), disabled: !inside },
    { id: 'rowBefore', label: t('adminEditor.table.rowBefore'), disabled: !inside },
    { id: 'colAfter', label: t('adminEditor.table.colAfter'), disabled: !inside },
    { id: 'colBefore', label: t('adminEditor.table.colBefore'), disabled: !inside },
    { id: 'deleteRow', label: t('adminEditor.table.deleteRow'), disabled: !inside },
    { id: 'deleteCol', label: t('adminEditor.table.deleteCol'), disabled: !inside },
    { id: 'headerRow', label: t('adminEditor.table.headerRow'), disabled: !inside },
    { id: 'deleteTable', label: t('adminEditor.table.deleteTable'), disabled: !inside },
  ];
});

function applyTable(id: string) {
  const c = chain();
  switch (id) {
    case 'insert':
      c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      break;
    case 'rowAfter':
      c.addRowAfter().run();
      break;
    case 'rowBefore':
      c.addRowBefore().run();
      break;
    case 'colAfter':
      c.addColumnAfter().run();
      break;
    case 'colBefore':
      c.addColumnBefore().run();
      break;
    case 'deleteRow':
      c.deleteRow().run();
      break;
    case 'deleteCol':
      c.deleteColumn().run();
      break;
    case 'headerRow':
      c.toggleHeaderRow().run();
      break;
    case 'deleteTable':
      c.deleteTable().run();
      break;
  }
}

const calloutIcons: Record<CalloutVariant, typeof Info> = {
  important: Info,
  tip: Lightbulb,
  warning: TriangleAlert,
};
const calloutItems = computed<MenuItem[]>(() =>
  CALLOUT_VARIANTS.map((variant) => ({
    id: variant,
    label: t(`adminEditor.callout.${variant}`),
    icon: calloutIcons[variant],
    pressed: read((e) => e.isActive('callout', { variant })),
  })),
);
const calloutActive = computed(() => read((e) => e.isActive('callout')));

const currentDir = computed<string>(() =>
  read((e) => {
    const heading: unknown = e.getAttributes('heading').dir;
    const paragraph: unknown = e.getAttributes('paragraph').dir;
    const dir = typeof heading === 'string' ? heading : paragraph;
    return dir === 'ltr' || dir === 'rtl' ? dir : 'auto';
  }),
);
const dirItems = computed<MenuItem[]>(() => [
  { id: 'auto', label: t('adminEditor.toolbar.dirAuto'), pressed: currentDir.value === 'auto' },
  {
    id: 'rtl',
    label: t('adminEditor.toolbar.dirRtl'),
    pressed: currentDir.value === 'rtl',
    shortcut: keys('rtl'),
  },
  {
    id: 'ltr',
    label: t('adminEditor.toolbar.dirLtr'),
    pressed: currentDir.value === 'ltr',
    shortcut: keys('ltr'),
  },
]);

const insertItems = computed<MenuItem[]>(() => [
  {
    id: 'h2',
    label: t('adminEditor.toolbar.heading2'),
    icon: Heading2,
    disabled: !read((e) => e.can().setHeading({ level: 2 })),
  },
  {
    id: 'h3',
    label: t('adminEditor.toolbar.heading3'),
    icon: Heading3,
    disabled: !read((e) => e.can().setHeading({ level: 3 })),
  },
  {
    id: 'bullet',
    label: t('adminEditor.toolbar.bulletList'),
    icon: List,
    disabled: !read((e) => e.can().toggleBulletList()),
  },
  {
    id: 'ordered',
    label: t('adminEditor.toolbar.orderedList'),
    icon: ListOrdered,
    disabled: !read((e) => e.can().toggleOrderedList()),
  },
  { id: 'table', label: t('adminEditor.table.insert'), icon: Table, disabled: inTable.value },
  { id: 'image', label: t('adminEditor.toolbar.image'), icon: Image },
  ...CALLOUT_VARIANTS.map((variant) => ({
    id: `callout:${variant}`,
    label: t(`adminEditor.callout.${variant}`),
    icon: calloutIcons[variant],
  })),
]);

function applyInsert(id: string) {
  const c = chain();
  if (id === 'h2') c.setHeading({ level: 2 }).run();
  else if (id === 'h3') c.setHeading({ level: 3 }).run();
  else if (id === 'bullet') c.toggleBulletList().run();
  else if (id === 'ordered') c.toggleOrderedList().run();
  else if (id === 'table') applyTable('insert');
  else if (id === 'image') emit('image');
  else if (id.startsWith('callout:')) {
    const variant = CALLOUT_VARIANTS.find((v) => id === `callout:${v}`);
    if (variant) c.toggleCallout(variant).run();
  }
}
</script>

<template>
  <div
    ref="root"
    class="ed-toolbar"
    role="toolbar"
    :aria-label="t('adminEditor.toolbar.label')"
    aria-orientation="horizontal"
  >
    <ToolbarButton
      :label="t('adminEditor.toolbar.undo')"
      :icon="Undo2"
      :shortcut="keys('undo')"
      :disabled="!read((e) => e.can().undo())"
      @activate="chain().undo().run()"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.redo')"
      :icon="Redo2"
      :shortcut="keys('redo')"
      :disabled="!read((e) => e.can().redo())"
      @activate="chain().redo().run()"
    />
    <span class="ed-toolbar__sep" role="separator" />

    <ToolbarMenu
      :label="t('adminEditor.toolbar.blockType')"
      :text="blockText"
      :items="blockItems"
      @select="applyBlock"
    />
    <span class="ed-toolbar__sep" role="separator" />

    <ToolbarButton
      :label="t('adminEditor.toolbar.strong')"
      :icon="Bold"
      :pressed="read((e) => e.isActive('bold'))"
      :shortcut="keys('bold')"
      @activate="chain().toggleBold().run()"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.italic')"
      :icon="Italic"
      :pressed="read((e) => e.isActive('italic'))"
      :shortcut="keys('italic')"
      @activate="chain().toggleItalic().run()"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.stitch')"
      :icon="Brackets"
      :pressed="read((e) => e.isActive('stitch'))"
      :shortcut="keys('stitch')"
      @activate="chain().toggleStitch().run()"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.wrapStitches')"
      :icon="WandSparkles"
      @activate="chain().wrapStitches().run()"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.hyperlink')"
      :icon="Link"
      :pressed="read((e) => e.isActive('link'))"
      :shortcut="keys('link')"
      @activate="emit('link')"
    />
    <span class="ed-toolbar__sep" role="separator" />

    <ToolbarButton
      :label="t('adminEditor.toolbar.bulletList')"
      :icon="List"
      :pressed="read((e) => e.isActive('bulletList'))"
      :shortcut="keys('bulletList')"
      @activate="chain().toggleBulletList().run()"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.orderedList')"
      :icon="ListOrdered"
      :pressed="read((e) => e.isActive('orderedList'))"
      :shortcut="keys('orderedList')"
      @activate="chain().toggleOrderedList().run()"
    />
    <ToolbarMenu
      :label="t('adminEditor.toolbar.table')"
      :icon="Table"
      :active="inTable"
      :items="tableItems"
      @select="applyTable"
    />
    <ToolbarButton
      :label="t('adminEditor.toolbar.image')"
      :icon="Image"
      @activate="emit('image')"
    />
    <ToolbarMenu
      :label="t('adminEditor.toolbar.callout')"
      :icon="Info"
      :active="calloutActive"
      :items="calloutItems"
      @select="(id) => applyInsert(`callout:${id}`)"
    />
    <span class="ed-toolbar__sep" role="separator" />

    <ToolbarMenu
      :label="t('adminEditor.toolbar.direction')"
      :icon="Languages"
      :active="currentDir !== 'auto'"
      :items="dirItems"
      @select="
        (id) =>
          chain()
            .setDirection(id === 'rtl' ? 'rtl' : id === 'ltr' ? 'ltr' : 'auto')
            .run()
      "
    />
    <ToolbarMenu
      :label="t('adminEditor.toolbar.insert')"
      :icon="Plus"
      :items="insertItems"
      @select="applyInsert"
    />
  </div>
</template>
