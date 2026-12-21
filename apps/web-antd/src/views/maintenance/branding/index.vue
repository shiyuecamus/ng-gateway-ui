<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { $t } from '@vben/locales';
import { updatePreferences } from '@vben/preferences';

import { Card, message, Spin } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  updateBrandingTitle,
  uploadBrandingFavicon,
  uploadBrandingLogo,
} from '#/api';
import {
  fallbackLogo,
  fetchBrandingPublic,
  setRuntimeFavicon,
} from '#/shared/branding';

import { buildBrandingFormSchema } from './modules/schemas';

defineOptions({ name: 'MaintenanceBranding' });

const MAX_LOGO_BYTES = 10 * 1024 * 1024;
const MAX_FAVICON_BYTES = 256 * 1024;

const loading = ref(false);
const lastUpdatedAtMs = ref<number>(Date.now());

function validateUploadFileType(file: File, kind: 'favicon' | 'logo'): boolean {
  const allowed =
    kind === 'logo'
      ? ['image/png', 'image/webp', 'image/jpeg']
      : ['image/x-icon', 'image/vnd.microsoft.icon', 'image/png'];

  if (!allowed.includes(file.type)) {
    message.error(
      $t('page.maintenance.branding.fileTypeNotSupported', {
        type: file.type || '<empty>',
      }),
    );
    return false;
  }
  return true;
}

function createBeforeSelect(kind: 'favicon' | 'logo') {
  return (file: unknown) => {
    const raw = ((file as any)?.originFileObj ?? file) as File | undefined;
    if (!raw) return false;

    const max = kind === 'logo' ? MAX_LOGO_BYTES : MAX_FAVICON_BYTES;
    if (typeof raw.size === 'number' && raw.size > max) {
      // Let the adapter remove it from fileList on change.
      (file as any).status = 'removed';
      return false;
    }

    if (!validateUploadFileType(raw, kind)) {
      (file as any).status = 'removed';
      return false;
    }

    // IMPORTANT: always return false to stop auto upload.
    // We will upload everything on "Save".
    return false;
  };
}

const [Form, formApi] = useVbenForm({
  schema: buildBrandingFormSchema({
    beforeLogoSelect: createBeforeSelect('logo'),
    beforeFaviconSelect: createBeforeSelect('favicon'),
  }),
  showDefaultActions: true,
  submitButtonOptions: {
    show: true,
    content: $t('page.maintenance.branding.save'),
  },
  resetButtonOptions: {
    show: false,
  },
  handleSubmit: async (values: Record<string, any>) => {
    const nextTitle = String(values?.title ?? '').trim();
    if (!nextTitle) return;
    loading.value = true;
    try {
      // NOTE:
      // - `logoFiles` / `faviconFiles` are modeled as Upload `fileList`.
      // - When we "echo" current runtime branding into Upload, entries only contain `url`
      //   (no `originFileObj`). We must only upload local files selected by user.
      const logoFile = values?.logoFiles?.[0]?.originFileObj as
        | File
        | undefined;
      const faviconFile = values?.faviconFiles?.[0]?.originFileObj as
        | File
        | undefined;

      if (logoFile) {
        await uploadBrandingLogo(logoFile);
      }
      if (faviconFile) {
        await uploadBrandingFavicon(faviconFile);
      }
      await updateBrandingTitle({ title: nextTitle });
      message.success($t('common.action.saveSuccess'));
      try {
        await refreshPreview();
      } catch (error) {
        console.warn(
          'Branding persisted but the preview could not be refreshed',
          error,
        );
      }
    } finally {
      loading.value = false;
    }
  },
});

const cacheBust = computed(() => {
  const v = lastUpdatedAtMs.value;
  return Number.isFinite(v) && v > 0 ? v : Date.now();
});

async function refreshPreview() {
  const branding = await fetchBrandingPublic();

  const updatedAtMs = branding.updatedAt
    ? new Date(branding.updatedAt).getTime()
    : Date.now();
  lastUpdatedAtMs.value =
    Number.isFinite(updatedAtMs) && updatedAtMs > 0 ? updatedAtMs : Date.now();

  const logoUrlWithBust = branding.logoUrl
    ? `${branding.logoUrl}?v=${cacheBust.value}`
    : undefined;
  const faviconUrlWithBust = branding.faviconUrl
    ? `${branding.faviconUrl}?v=${cacheBust.value}`
    : undefined;

  // Echo current runtime branding into Upload, so Upload itself can preview "current" images.
  await formApi.setValues(
    {
      title: branding.title,
      logoFiles: logoUrlWithBust
        ? [{ uid: 'logo', name: 'logo', status: 'done', url: logoUrlWithBust }]
        : undefined,
      faviconFiles: faviconUrlWithBust
        ? [
            {
              uid: 'favicon',
              name: 'favicon',
              status: 'done',
              url: faviconUrlWithBust,
            },
          ]
        : undefined,
    },
    false,
  );

  if (faviconUrlWithBust) {
    setRuntimeFavicon(faviconUrlWithBust);
  }

  if (branding.title) {
    document.title = branding.title;
  }

  // Sync global runtime preferences immediately so the layout updates without a hard refresh.
  // This also updates localStorage to avoid stale values on next reload.
  updatePreferences({
    app: {
      name: branding.title,
    },
    logo: {
      source: logoUrlWithBust ?? fallbackLogo,
      sourceDark: '',
    },
  });
}

onMounted(async () => {
  try {
    await refreshPreview();
  } catch {
    // dev fallback: keep public assets
  }
});
</script>

<template>
  <Card>
    <Spin :spinning="loading">
      <Form />
    </Spin>
  </Card>
</template>
