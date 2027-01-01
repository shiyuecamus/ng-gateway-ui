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

const target = detail.operation.target_snapshot.resolution.target;
if (target.kind === 'point') {
  const value = target.input.logical;
  // @ts-expect-error Parameter commands and points have different immutable identities.
  const action: number = target.input.actionId;
  if (value.dataType === 12) {
    const hex: string = value.value;
    // @ts-expect-error Binary evidence is a canonical hex string.
    const bytes: number[] = value.value;
    void [hex, bytes];
  }
  void action;
} else if (target.kind === 'method') {
  const args = target.input.arguments;
  // @ts-expect-error A method has a signature and ordered inputs, not point parameters.
  const parameters = target.input.parameters;
  void [args, parameters];
} else {
  const command: string = target.input.command;
  void command;
}
