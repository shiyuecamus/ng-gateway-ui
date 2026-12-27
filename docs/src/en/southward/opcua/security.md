---
title: 'OPC UA endpoints, certificates and local credentials'
description: 'Verify the server, the local application and the user before commissioning or rotating an identity.'
---

## Review three identities

Open **Southward → Device commissioning** and choose OPC UA. A temporary session is restricted to the exact endpoint and interface approved for isolated commissioning. For equipment already in service, use passive observation of existing traffic. Resuming setup sends no requests.

1. **Server application**. Match the endpoint URL, server application URI, policy and mode. Preview the public server certificate and verify its subject, names, URI, dates and SHA-256 fingerprint against an independent trusted source before pinning it. A discovery response alone cannot establish trust.
2. **Gateway application**. The same `applicationUri` in the same installation uses the same application key pair. A different URI selects a different identity. Export the public application certificate from the endpoint list for registration by the server operator. An accepted `clientCertificateSha256` binds activation to the reviewed client certificate. Temporary and production sessions use separate server trust stores.
3. **User**. Select `{"kind":"anonymous"}` for anonymous access. The `userPassword`, `issuedToken` and `certificate` modes require SignAndEncrypt, the exact `serverUri` and a single pinned server certificate. An advertised token type only indicates support. Even a successfully browsed directory requires separate checks of production values, quality and control permissions.

Policy IDs are 0 (None), 3 (Basic256Sha256), 4 (Aes128_Sha256_RsaOaep) and 5 (Aes256_Sha256_RsaPss). Mode IDs are 1 (None), 2 (Sign) and 3 (SignAndEncrypt). None provides neither confidentiality nor server authentication. Basic128Rsa15 and Basic256 are rejected. Choose an approved encrypted combination for production.

## Install a local profile

An installation administrator provisions `credentials/opcua` under the gateway runtime directory. On Unix, use a dedicated directory owned by the service account or root with mode 0700. Restrict files to that account or root with mode 0600 or 0400. Symlinks and multiple hard links are refused. On other platforms restrict access using deployment ACLs. Keep originals out of source control, uploads, workbooks, command-line arguments and logs.

The private UTF-8 file below uses placeholders. Generate a new private 32-byte nonce with a cryptographically secure random source for each file. Encode it as 64 hexadecimal characters. Hash the original DER bytes of the independently verified server certificate. Match both application URIs and the exact URL, including any trailing slash.

```json
{
  "nonce": "<64 random hex characters>",
  "url": "opc.tcp://192.0.2.15:4840/",
  "applicationUri": "urn:example:gateway:west",
  "serverUri": "urn:example:plant:opcua",
  "securityPolicy": 3,
  "serverCertificateSha256": "<64 lowercase hex characters>",
  "identity": {
    "kind": "userPassword",
    "username": "<account>",
    "password": "<local secret>"
  }
}
```

| Identity | Fields in the local `identity` object |
| --- | --- |
| `userPassword` | `kind`, `username` and `password` |
| `issuedToken` | `kind` and standard Base64 `token` |
| `certificate` | `kind`, PEM `certificate` and PEM `privateKey`. Manage the user certificate separately from the application certificate |

Limit each profile to 256 KiB. Compute SHA-256 over its final bytes, including whitespace and newlines. Use the 64 lowercase hexadecimal digits as the filename, followed by `.json`. Enter only the digest as the local credential reference. The channel stores the kind and `auth.credentialRef`. This format rejects inline passwords, tokens and private keys. Provision local profiles before recreating older connections.

## Activation and rotation

Local files are checked during review, submission and session creation. Resolve a missing file, changed profile, certificate mismatch or destination mismatch before retrying. Install a new profile and review the new reference to rotate credentials. Confirm reconnection impacts before replacing a running session. Changing a file alone does not revoke an already authenticated session.

The current validator requires a non-CA application identity and rejects CA status, path length constraints and key-cert-sign usage. A CA-issued chain additionally needs the issuer and a current signed revocation list in the corresponding store. Temporary connections cannot inherit them from a production channel. A leaf pin alone cannot establish that such a chain was checked. Consult the [application certificate fields](https://reference.opcfoundation.org/specs/OPC-10000-6/6.2.2) and [certificate trust checks](https://reference.opcfoundation.org/specs/OPC-10000-4/6.1.3) before site testing.

For endpoint mismatches check the URL, URI and token type. For local credential errors check the reference, permissions and binding. For trust failures check names, purpose, dates and fingerprints. For sign-in refusals check account status. Do not retry by disabling verification, switching to anonymous access or expanding the allowed destination.
