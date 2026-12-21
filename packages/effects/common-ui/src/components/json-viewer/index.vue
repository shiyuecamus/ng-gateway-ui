<script lang="ts" setup>
import type { SetupContext } from 'vue';

import type { Recordable } from '@vben/types';

import type {
  JsonViewerAction,
  JsonViewerProps,
  JsonViewerToggle,
  JsonViewerValue,
} from './types';

import { computed, ref, useAttrs } from 'vue';
// @ts-ignore
import VueJsonViewer from 'vue-json-viewer';

import { $t } from '@vben/locales';

import { isBoolean } from '@vben-core/shared/utils';

import { useClipboard } from '@vueuse/core';
// @ts-ignore
import JsonBigint from 'json-bigint';

import TextValue from './text-value.vue';

defineOptions({ name: 'JsonViewer' });

const props = withDefaults(defineProps<JsonViewerProps>(), {
  expandDepth: 1,
  copyable: false,
  sort: false,
  boxed: false,
  theme: 'default-json-theme',
  expanded: false,
  previewMode: false,
  showArrayIndex: true,
  showDoubleQuotes: false,
});

const emit = defineEmits<{
  click: [event: MouseEvent];
  copied: [event: JsonViewerAction];
  keyClick: [key: string];
  toggle: [param: JsonViewerToggle];
  valueClick: [value: JsonViewerValue];
}>();

const attrs: SetupContext['attrs'] = useAttrs();

const textOnly = import.meta.env.NG_GATEWAY;
const { copy, copied } = useClipboard({ legacy: true });
const copyFailed = ref(false);
async function copyValue(event: MouseEvent) {
  const trigger = event.currentTarget;
  if (!(trigger instanceof HTMLElement)) return;
  try {
    copyFailed.value = false;
    const text =
      typeof props.value === 'string'
        ? props.value
        : JsonBigint().stringify(props.value, null, 2);
    await copy(text);
    emit('copied', {
      action: 'copy',
      text,
      trigger,
    });
  } catch (error) {
    copyFailed.value = true;
    console.warn('JSON copy failed', error);
  }
}

function handleClick(event: MouseEvent) {
  if (
    event.target instanceof HTMLElement &&
    event.target.classList.contains('jv-item')
  ) {
    const pathNode = event.target.closest('.jv-push');
    if (!pathNode || !pathNode.hasAttribute('path')) {
      return;
    }
    const param: JsonViewerValue = {
      el: event.target,
      path: pathNode.getAttribute('path') || '',
      depth: Number(pathNode.getAttribute('depth')) || 0,
      value: event.target.textContent || undefined,
    };

    param.value = JSON.parse(param.value);
    emit('valueClick', param);
  }
  emit('click', event);
}

// 支持显示 bigint 数据，如较长的订单号
const jsonData = computed<Record<string, any>>(() => {
  if (typeof props.value !== 'string') {
    return props.value || {};
  }

  try {
    return JsonBigint({ storeAsString: true }).parse(props.value);
  } catch (error) {
    console.error('JSON parse error:', error);
    return {};
  }
});

const bindProps = computed<Recordable<any>>(() => {
  const copyable = {
    copyText: $t('ui.jsonViewer.copy'),
    copiedText: $t('ui.jsonViewer.copied'),
    timeout: 2000,
    ...(isBoolean(props.copyable) ? {} : props.copyable),
  };

  return {
    ...props,
    ...attrs,
    value: jsonData.value,
    onCopied: (event: JsonViewerAction) => emit('copied', event),
    onKeyclick: (key: string) => emit('keyClick', key),
    onClick: (event: MouseEvent) => handleClick(event),
    copyable: props.copyable ? copyable : false,
  };
});
</script>
<template>
  <div
    v-if="textOnly"
    class="jv-container overflow-auto"
    :class="[theme, { boxed }]"
  >
    <div class="jv-code">
      <button
        v-if="copyable"
        type="button"
        class="jv-button float-right ml-2"
        @click="copyValue"
      >
        {{ copied ? $t('ui.jsonViewer.copied') : $t('ui.jsonViewer.copy') }}
      </button>
      <span v-if="copyFailed" role="alert">{{
        $t('ui.jsonViewer.failed')
      }}</span>
      <TextValue :value="jsonData" :depth="expandDepth" :sort="sort" />
    </div>
  </div>
  <VueJsonViewer v-else v-bind="bindProps">
    <template #copy="slotProps">
      <slot name="copy" v-bind="slotProps"></slot>
    </template>
  </VueJsonViewer>
</template>
<style lang="scss">
@use './style.scss';
</style>
