<script lang="ts" setup>
defineOptions({
  name: 'Copyright',
});

withDefaults(defineProps<Props>(), {
  companyName: 'Vben Admin',
  companySiteLink: '',
  date: '2025',
  icp: '',
  icpLink: '',
});

const allowLinks = !import.meta.env.NG_GATEWAY;

interface Props {
  companyName?: string;
  companySiteLink?: string;
  date?: string;
  icp?: string;
  icpLink?: string;
}
</script>

<template>
  <div class="text-md flex-center">
    <!-- ICP Link -->
    <a
      v-if="icp && icpLink && allowLinks"
      :href="icpLink"
      rel="noopener noreferrer"
      class="hover:text-primary-hover mx-1"
      target="_blank"
    >
      {{ icp }}
    </a>
    <span v-else-if="icp" class="mx-1">{{ icp }}</span>

    <!-- Copyright Text -->
    Copyright © {{ date }}

    <!-- Company Link -->
    <a
      v-if="companyName && companySiteLink && allowLinks"
      :href="companySiteLink"
      rel="noopener noreferrer"
      class="hover:text-primary-hover mx-1"
      target="_blank"
    >
      {{ companyName }}
    </a>
    <span v-else-if="companyName" class="mx-1">{{ companyName }}</span>
  </div>
</template>
