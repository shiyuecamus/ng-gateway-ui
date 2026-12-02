import type { CertificatePreviewRequest } from '../../src/api/generated/certificate-request';
import type { CertificatePreviewView } from '../../src/api/generated/certificate-view';

declare const file: File;
declare const preview: CertificatePreviewView;
const upload: CertificatePreviewRequest = { file };

const publicDer: string = preview.der_base64;
const addresses: string[] = preview.ip_addresses;
// @ts-expect-error Certificate bytes are uploaded as a browser file.
const invalidUpload: CertificatePreviewRequest = { file: 'certificate.der' };
// @ts-expect-error The former mixed-case JSON field has been retired.
const legacyDer = preview.derBase64;

void [upload, publicDer, addresses, invalidUpload, legacyDer];
