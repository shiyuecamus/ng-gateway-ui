import type { EngineeringCommitRequest } from '../../src/api/generated/engineering-commit-request';
import type { EngineeringCommitView } from '../../src/api/generated/engineering-commit-view';

declare const file: File;
const upload: EngineeringCommitRequest = { file };
// @ts-expect-error The commit body carries a browser file in its exact multipart field.
const invalid: EngineeringCommitRequest = { file: 'original.scd' };
declare const commit: EngineeringCommitView;
const bytes: string = commit.size_bytes;
// @ts-expect-error The file byte count must preserve all 64 bits.
const rounded: number = commit.size_bytes;
void [upload, invalid, bytes, rounded];
