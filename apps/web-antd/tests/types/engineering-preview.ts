import type { EngineeringPreviewRequest } from '../../src/api/generated/engineering-preview-request';
import type { EngineeringPreviewView } from '../../src/api/generated/engineering-preview-view';

const query: EngineeringPreviewRequest = { offset: 0, limit: 16 };
declare const preview: EngineeringPreviewView;
const serverCount: number = preview.total_servers;
const name: null | string = preview.servers[0]?.ied_name ?? null;
// @ts-expect-error The obsolete mixed-case server count is no longer declared.
const oldCount = preview.totalServers;
void [query, serverCount, name, oldCount];
