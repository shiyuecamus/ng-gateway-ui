// Generated from the Rust management certificate contract.

/**
 * Serialize the validated certificate fields while they still borrow the original upload.
 */
export interface CertificatePreviewView {
  /**
   * Application URIs from the subject alternative names.
   */
  application_uris: string[];
  /**
   * Public certificate DER in standard Base64.
   */
  der_base64: string;
  /**
   * DNS names from the subject alternative names.
   */
  dns_names: string[];
  /**
   * IP addresses from the subject alternative names.
   */
  ip_addresses: string[];
  /**
   * Rendered issuer distinguished name.
   */
  issuer: string;
  /**
   * End of the certificate validity interval.
   */
  not_after: string;
  /**
   * Beginning of the certificate validity interval.
   */
  not_before: string;
  /**
   * Certificate serial number in colon-delimited hexadecimal.
   */
  serial: string;
  /**
   * SHA-256 fingerprint of the exact DER bytes.
   */
  sha256_hex: string;
  /**
   * Rendered subject distinguished name.
   */
  subject: string;
  /**
   * Whether the server clock falls inside the certificate validity interval.
   */
  valid_now: boolean;
}
