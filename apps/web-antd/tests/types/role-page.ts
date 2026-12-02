import type { RolePageRequest } from '../../src/api/generated/role-page-request';
import type {
  RolePageRecord,
  RolePageView,
} from '../../src/api/generated/role-page-view';

const defaults: RolePageRequest = {};
const filtered: RolePageRequest = { name: 'operator', page_size: '500' };
const url = new URL('/api/role/page', 'http://localhost');
for (const [key, value] of Object.entries({ ...defaults, ...filtered })) {
  if (value !== null && value !== undefined)
    url.searchParams.set(key, String(value));
}

export function rolePageTotal(value: RolePageView): bigint {
  return BigInt(value.total);
}

rolePageTotal({
  records: [],
  total: '9007199254740993',
  pages: 1,
  page: 1,
  page_size: 50,
});
const metadata: RolePageRecord['additional_info'][] = [
  null,
  true,
  1,
  'label',
  [{ site: 'north' }],
];
// @ts-expect-error Query contract rejects legacy camelCase.
const legacy: RolePageRequest = { pageSize: '10' };
// @ts-expect-error The total is a decimal string even when the number would fit.
rolePageTotal({ records: [], total: 1, pages: 1, page: 1, page_size: 50 });
// @ts-expect-error Required response fields cannot be inferred from the request.
rolePageTotal(filtered);
void legacy;
void metadata;
