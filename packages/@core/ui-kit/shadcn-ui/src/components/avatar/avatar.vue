<script setup lang="ts">
import type {
  AvatarFallbackProps,
  AvatarImageProps,
  AvatarRootProps,
} from 'reka-ui';

import type { CSSProperties } from 'vue';

import type { ClassType } from '@vben-core/typings';

import { computed, ref, watch } from 'vue';

import { UserRound } from '@vben-core/icons';

import { Avatar, AvatarFallback, AvatarImage } from '../../ui';

interface Props extends AvatarFallbackProps, AvatarImageProps, AvatarRootProps {
  alt?: string;
  class?: ClassType;
  dot?: boolean;
  dotClass?: ClassType;
  fallbackSrc?: string;
  fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';
  size?: number;
}

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(defineProps<Props>(), {
  alt: 'avatar',
  as: 'button',
  dot: false,
  dotClass: 'bg-green-500',
  fit: 'cover',
});

const imageStyle = computed<CSSProperties>(() => {
  const { fit } = props;
  if (fit) {
    return { objectFit: fit };
  }
  return {};
});

// A failed personal image gets one fallback. Brand logos do not opt in.
const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
const source = computed(() =>
  (failed.value || !props.src) && props.fallbackSrc
    ? props.fallbackSrc
    : props.src,
);

function onImageStatus(status: string) {
  if (
    status === 'error' &&
    props.fallbackSrc &&
    source.value !== props.fallbackSrc
  ) {
    failed.value = true;
  }
}

const text = computed(() => {
  return props.alt.slice(-2).toUpperCase();
});

const rootStyle = computed(() => {
  return props.size !== undefined && props.size > 0
    ? {
        height: `${props.size}px`,
        width: `${props.size}px`,
      }
    : {};
});
</script>

<template>
  <div
    :class="props.class"
    :style="rootStyle"
    class="relative flex flex-shrink-0 items-center"
  >
    <Avatar :class="props.class" class="size-full">
      <AvatarImage
        :key="source"
        :alt="alt"
        :src="source"
        :style="imageStyle"
        @loading-status-change="onImageStatus"
      />
      <AvatarFallback>
        <UserRound v-if="fallbackSrc" role="img" :aria-label="alt" />
        <template v-else>{{ text }}</template>
      </AvatarFallback>
    </Avatar>
    <span
      v-if="dot"
      :class="dotClass"
      class="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background"
    >
    </span>
  </div>
</template>
