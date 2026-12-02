import type { CertificatePreviewRequest } from '#/api/generated/certificate-request';
import type { CertificatePreviewView } from '#/api/generated/certificate-view';

import { requestClient } from '#/api/request';

export async function previewCertificate(
  file: NonNullable<CertificatePreviewRequest[string]>,
) {
  const data = new FormData();
  data.append('file', file);
  return requestClient.post<CertificatePreviewView>(
    '/certificate/preview',
    data,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
}
