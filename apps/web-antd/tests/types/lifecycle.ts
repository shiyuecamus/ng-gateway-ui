import type { LifecycleView } from '../../src/api/generated/lifecycle-view';

declare const value: LifecycleView;
const channels: string = value.channels;
const watermark: null | string | undefined =
  value.previous_run?.forwarding?.publication_wakes;
// @ts-expect-error Installation counters retain all 64 bits as decimal strings.
const numeric: number = value.channels;
void [channels, watermark, numeric];
