import type { UserPageRequest } from '../../src/api/generated/user-page-request';
import type {
  UserPageRecord,
  UserPageView,
} from '../../src/api/generated/user-page-view';

const input: UserPageRequest = { username: 'operator', page_size: '500' };
const user: UserPageRecord = {
  additional_info: ['north', { regions: [null, 1] }],
  avatar: null,
  created_at: '2026-11-01T00:00:00Z',
  email: null,
  id: 11,
  nickname: 'Operator',
  phone: null,
  status: 0,
  updated_at: null,
  username: 'operator',
};
const view: UserPageView = {
  records: [user],
  total: '1',
  pages: 1,
  page: 1,
  page_size: 500,
};

// @ts-expect-error Old camelCase page size is absent from the request.
const legacy: UserPageRequest = { pageSize: '10' };
// @ts-expect-error Credential fields are absent from the page record.
const password: string = user.password;
// @ts-expect-error Record totals cannot use JavaScript numbers on the wire.
const numericTotal: UserPageView = { ...view, total: 1 };
void [input, view, legacy, password, numericTotal];
