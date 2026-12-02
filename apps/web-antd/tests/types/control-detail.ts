import type { ControlDetailRequest } from '../../src/api/generated/control-detail-request';
import type { ControlDetailView } from '../../src/api/generated/control-detail-view';

const id: ControlDetailRequest = 'e9e40fa1-27c2-4161-ae14-34038ccd899e';
declare const detail: ControlDetailView;
const revision: string = detail.operation.configuration_revision;
const epoch: null | string | undefined =
  detail.current_observation?.origin.config_epoch;

// @ts-expect-error The native path accepts a scalar UUID.
const objectPath: ControlDetailRequest = { id };
// @ts-expect-error The management response no longer exposes this field.
const retired: string = detail.operation.operationId;
void [id, revision, epoch, objectPath, retired];
