<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{
  depth: number;
  label?: string;
  sort: boolean;
  value: unknown;
}>();

// Only expanded branches produce child nodes. Neither labels nor values become
// HTML, even when a device reports a URL or an HTML response body.
const expanded = ref(props.depth > 0);
const array = computed(() => Array.isArray(props.value));
const children = computed(() => {
  if (props.value === null || typeof props.value !== 'object') return null;
  const items = Object.entries(props.value);
  if (props.sort && !array.value) items.sort(([a], [b]) => a.localeCompare(b));
  return items;
});
const summary = computed(() => {
  const start = array.value ? '[' : '{';
  const end = array.value ? ']' : '}';
  return expanded.value ? start : `${start} … ${children.value?.length} ${end}`;
});
const key = computed(() =>
  props.label === undefined ? '' : `${JSON.stringify(props.label)}: `,
);
</script>
<template>
  <details
    v-if="children?.length"
    :open="expanded"
    @toggle="expanded = ($event.currentTarget as HTMLDetailsElement).open"
  >
    <summary class="cursor-pointer">
      <span class="jv-key">{{ key }}</span>
      <span class="text-muted-foreground">{{ summary }}</span>
    </summary>
    <div v-if="expanded" class="border-l pl-4">
      <TextValue
        v-for="[name, item] in children"
        :key="name"
        :label="array ? undefined : name"
        :value="item"
        :depth="depth - 1"
        :sort="sort"
      />
    </div>
    <span v-if="expanded" class="text-muted-foreground">{{
      array ? ']' : '}'
    }}</span>
  </details>
  <div v-else class="whitespace-pre-wrap break-all">
    <span class="jv-key">{{ key }}</span>
    <span class="jv-item" :class="`jv-${typeof value}`">{{
      JSON.stringify(value)
    }}</span>
  </div>
</template>
