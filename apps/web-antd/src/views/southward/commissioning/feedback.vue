<script setup lang="ts">
import type { EditRule } from './feedback';

import {
  Button,
  Checkbox,
  FormItem,
  Input,
  InputNumber,
  Select,
} from 'ant-design-vue';

import { rule } from './feedback';
import { tr } from './workspace';

const props = defineProps<{ action: boolean }>();
const rules = defineModel<EditRule[]>({ required: true });
function add() {
  rules.value = [...rules.value, rule(props.action)];
}
function remove(index: number) {
  rules.value = rules.value.filter((_, i) => i !== index);
}
</script>

<template>
  <div class="my-3">
    <div class="mb-3 flex items-center justify-between gap-2">
      <strong>{{ tr('feedback') }}</strong>
      <Button :disabled="rules.length >= 8" size="small" @click="add">
        {{ tr('addFeedback') }}
      </Button>
    </div>
    <p v-if="rules.length === 0" class="mb-2 text-sm text-muted-foreground">
      {{ tr('noFeedback') }}
    </p>
    <div
      v-for="(item, index) in rules"
      :key="index"
      class="mb-3 rounded-lg border p-3"
    >
      <FormItem :label="tr('feedbackKey')">
        <Input v-model:value="item.point" :aria-label="tr('feedbackKey')" />
      </FormItem>
      <FormItem :label="tr('feedbackBasis')">
        <Select
          v-model:value="item.basis"
          :aria-label="tr('feedbackBasis')"
          :options="[
            { value: 'source_good', label: tr('feedbackSourceGood') },
            { value: 'complete_read', label: tr('feedbackCompleteRead') },
          ]"
        />
      </FormItem>
      <FormItem :label="tr('expect')">
        <Select
          v-model:value="item.kind"
          :aria-label="tr('expect')"
          :options="
            ['constant', action ? 'argument' : 'written'].map((value) => ({
              value,
              label: tr(`expectation.${value}`),
            }))
          "
        />
      </FormItem>
      <FormItem v-if="item.kind === 'argument'" :label="tr('argumentKey')">
        <Input v-model:value="item.argument" :aria-label="tr('argumentKey')" />
      </FormItem>
      <FormItem v-if="item.kind === 'constant'" :label="tr('literal')">
        <Input v-model:value="item.literal" :aria-label="tr('literal')" />
      </FormItem>
      <div class="grid gap-x-2 sm:grid-cols-3">
        <FormItem :label="tr('stable')">
          <InputNumber
            v-model:value="item.stable"
            class="w-full"
            :aria-label="tr('stable')"
            :min="0"
            :max="299999"
            :precision="0"
          />
        </FormItem>
        <FormItem :label="tr('timeout')">
          <InputNumber
            v-model:value="item.timeout"
            class="w-full"
            :aria-label="tr('timeout')"
            :min="1"
            :max="300000"
            :precision="0"
          />
        </FormItem>
        <FormItem :label="tr('tolerance')">
          <InputNumber
            v-model:value="item.tolerance"
            class="w-full"
            :aria-label="tr('tolerance')"
            :min="0"
          />
        </FormItem>
      </div>
      <div class="flex items-center justify-between gap-2">
        <Checkbox v-model:checked="item.changed">
          {{ tr('requireChange') }}
        </Checkbox>
        <Button size="small" type="link" @click="remove(index)">
          {{ tr('removeRule') }}
        </Button>
      </div>
    </div>
  </div>
</template>
