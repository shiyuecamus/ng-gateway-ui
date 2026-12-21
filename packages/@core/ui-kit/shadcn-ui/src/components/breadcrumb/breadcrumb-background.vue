<script lang="ts" setup>
import type { BreadcrumbProps } from './types';

import { VbenIcon } from '../icon';

interface Props extends BreadcrumbProps {}

defineOptions({ name: 'Breadcrumb' });
const { breadcrumbs, showIcon } = defineProps<Props>();

const emit = defineEmits<{ select: [string] }>();

function handleClick(index: number, path?: string) {
  if (!path || index === breadcrumbs.length - 1) {
    return;
  }
  emit('select', path);
}
</script>
<template>
  <ul class="flex">
    <TransitionGroup name="breadcrumb-transition">
      <template
        v-for="(item, index) in breadcrumbs"
        :key="`${item.path}-${item.title}-${index}`"
      >
        <li>
          <button type="button" @click.stop="handleClick(index, item.path)">
            <span class="flex-center z-10 h-full">
              <VbenIcon
                v-if="showIcon"
                :icon="item.icon"
                class="mr-1 size-4 flex-shrink-0"
              />
              <span
                :class="{
                  'font-normal text-foreground':
                    index === breadcrumbs.length - 1,
                }"
                >{{ item.title }}
              </span>
            </span>
          </button>
        </li>
      </template>
    </TransitionGroup>
  </ul>
</template>
<style scoped>
li {
  @apply h-7;
}

li button {
  @apply relative mr-9 flex h-7 items-center bg-accent py-0 pl-[5px] pr-2 text-[13px] text-muted-foreground;
}

li button > span {
  @apply -ml-3;
}

li:first-child button > span {
  @apply -ml-1;
}

li:first-child button {
  @apply rounded-[4px_0_0_4px] pl-[15px];
}

li:first-child button::before {
  @apply border-none;
}

li:last-child button {
  @apply rounded-[0_4px_4px_0] pr-[15px];
}

li:last-child button::after {
  @apply border-none;
}

li button::before,
li button::after {
  @apply absolute top-0 h-0 w-0 border-[.875rem] border-solid border-accent content-[''];
}

li button::before {
  @apply -left-7 z-10 border-l-transparent;
}

li button::after {
  @apply left-full border-transparent border-l-accent;
}

li:not(:last-child) button:hover {
  @apply bg-accent-hover;
}

li:not(:last-child) button:hover::before {
  @apply border-accent-hover border-l-transparent;
}

li:not(:last-child) button:hover::after {
  @apply border-l-accent-hover;
}
</style>
