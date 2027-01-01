// Generated from the Rust management control-detail contract.

/**
 * A lossless unsigned 64-bit integer on the management wire.
 */
export type DecimalU64 = string;
export type JsonValue =
  | boolean
  | JsonValue[]
  | null
  | number
  | string
  | {
      [k: string]: JsonValue | undefined;
    };
export type DataTypeCode =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14;
export type ControlSendPhase =
  | 'action'
  | 'cancel'
  | 'operate'
  | 'parameterWrite'
  | 'select'
  | 'selectWithValue';
export type ControlHistoryState =
  | 'awaitingTermination'
  | 'cancelled'
  | 'dispatching'
  | 'expired'
  | 'failedBeforeDispatch'
  | 'indeterminate'
  | 'partialProtocolCompleted'
  | 'partialServiceAccepted'
  | 'protocolRejected'
  | 'protocolSucceeded'
  | 'registered'
  | 'releasePending'
  | 'releasePendingLate'
  | 'resolvedByOperator'
  | 'selected'
  | 'serviceAccepted';
export type ControlFootprintView =
  | {
      end_exclusive: string;
      kind: 'range';
      space: string;
      start: string;
    }
  | {
      key: string;
      kind: 'object';
      space: string;
    }
  | {
      kind: 'wholeAuthority';
    };

/**
 * Current durable evidence and the separately observed point state.
 */
export interface ControlDetailView {
  /**
   * Server-projected cancellation eligibility for this operator.
   */
  can_cancel: boolean;
  /**
   * Current field observation, independent of physical execution evidence.
   */
  current_observation: null | ObservationView;
  /**
   * Original operation events, in retained order.
   */
  events: ControlEventView[];
  /**
   * Ordered feedback from the execution window, never reconstructed from a current read.
   */
  feedback: FeedbackView[];
  operation: ControlOperationView;
}
export interface ObservationView {
  data_time: null | ObservationDataTime;
  freshness: string;
  origin: OriginView;
  point_id: number;
  point_key: string;
  protocol_time: null | ProtocolObservationTime;
  received_time: null | string;
  source_quality: SourceQualityView;
  source_time: null | string;
  source_time_status: string;
  state_changed_at: string;
  time_quality: null | TimeQualityView;
  update_kind: string;
  value: JsonValue;
  value_type: DataTypeCode | null;
}
export interface ObservationDataTime {
  fallback: null | {
    [k: string]: undefined | unknown;
  };
  origin: string;
  time: string;
}
export interface OriginView {
  config_epoch: DecimalU64 | null;
  session_epoch: DecimalU64 | null;
  source_epoch: DecimalU64 | null;
  source_id: null | string;
}
export interface ProtocolObservationTime {
  kind: string;
  time: string;
}
export interface SourceQualityView {
  raw: null | RawQualityView;
  test: boolean | null;
  validity: 'good' | 'invalid' | 'questionable' | 'unknown';
}
export interface RawQualityView {
  bit_len: number;
  bytes: number[];
  protocol: string;
}
export interface TimeQualityView {
  accuracy: null | number;
  clock_failure: boolean | null;
  clock_not_synchronized: boolean | null;
  leap_seconds_known: boolean | null;
  raw: null | RawQualityView;
  substituted: boolean | null;
  summer_time: boolean | null;
  validity: string;
}
/**
 * Borrow one retained audit event from the operation's owner.
 */
export interface ControlEventView {
  /**
   * Authenticated actor, when established.
   */
  actor: null | string;
  /**
   * Authenticated cancellation intent, when this event records it.
   */
  cancellation: ControlCancellationView | null;
  /**
   * Original driver completion fingerprint, when this event supplies it.
   */
  completion_fingerprint: null | string;
  /**
   * Original evidence as retained.
   */
  evidence: JsonValue | null;
  /**
   * Operation that owns the event.
   */
  operation_id: string;
  /**
   * Protocol phase, when this event carries one.
   */
  phase: ControlSendPhase | null;
  /**
   * State before this event.
   */
  previous_state: ControlHistoryState | null;
  /**
   * Original event reason.
   */
  reason: string;
  /**
   * Durable event time.
   */
  recorded_at: string;
  /**
   * Exact sequence within the operation.
   */
  sequence: string;
  /**
   * State recorded by this event.
   */
  state:
    | 'awaitingTermination'
    | 'cancelled'
    | 'dispatching'
    | 'expired'
    | 'failedBeforeDispatch'
    | 'indeterminate'
    | 'partialProtocolCompleted'
    | 'partialServiceAccepted'
    | 'protocolRejected'
    | 'protocolSucceeded'
    | 'registered'
    | 'releasePending'
    | 'releasePendingLate'
    | 'resolvedByOperator'
    | 'selected'
    | 'serviceAccepted';
}
/**
 * One retained cancellation intent and its original actor.
 */
export interface ControlCancellationView {
  /**
   * Cancellation business identity.
   */
  idempotency_key: string;
  /**
   * Original authenticated operator.
   */
  principal: string;
  /**
   * Original operator reason.
   */
  reason: string;
  /**
   * Durable identity of the cancellation.
   */
  request_id: string;
  /**
   * Accepted intent time.
   */
  requested_at: string;
}
/**
 * Feedback observed during an operation. It does not replace its protocol result.
 */
export interface FeedbackView {
  /**
   * Immediately preceding state, if the effective phase was granted.
   */
  baseline: JsonValue | null;
  /**
   * Frozen expected value and acceptance condition.
   */
  condition:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Passive observation deadline.
   */
  deadline_ms: null | string;
  /**
   * The actual stored observation and its provenance.
   */
  observation: JsonValue | null;
  /**
   * The point bound at execution.
   */
  point_id: number;
  /**
   * Independent disposition of the observed state.
   */
  verdict: string;
}
/**
 * Original intent and current durable operation state.
 */
export interface ControlOperationView {
  /**
   * Exact physical authority binding revision.
   */
  authority_binding_revision: string;
  binding: ControlBindingView;
  /**
   * Recorded cancellation intent, when present.
   */
  cancellation: ControlCancellationView | null;
  /**
   * Original source channel.
   */
  channel_id: number;
  /**
   * Original client evidence as it was retained.
   */
  client_request:
    | boolean
    | JsonValue[]
    | null
    | number
    | string
    | {
        [k: string]: JsonValue | undefined;
      };
  /**
   * Completion fingerprint, when the original invocation has completed.
   */
  completion_fingerprint: null | string;
  /**
   * Exact configuration revision used to accept the operation.
   */
  configuration_revision: string;
  /**
   * Registration time.
   */
  created_at: string;
  /**
   * Original absolute send deadline.
   */
  deadline: string;
  /**
   * Original source device.
   */
  device_id: number;
  /**
   * Exact number of retained events.
   */
  event_count: string;
  /**
   * Immutable operation fingerprint.
   */
  fingerprint: string;
  /**
   * Original business deduplication key.
   */
  idempotency_key: string;
  /**
   * Durable operation identity.
   */
  operation_id: string;
  /**
   * Latest protocol phase for which an action was admitted.
   */
  phase: ControlSendPhase | null;
  /**
   * Historical bits of admitted phases.
   */
  phase_mask: number;
  /**
   * Authenticated actor recorded when the operation was registered.
   */
  principal: string;
  /**
   * Original operation scope.
   */
  scope: string;
  /**
   * Current retained operation state.
   */
  state:
    | 'awaitingTermination'
    | 'cancelled'
    | 'dispatching'
    | 'expired'
    | 'failedBeforeDispatch'
    | 'indeterminate'
    | 'partialProtocolCompleted'
    | 'partialServiceAccepted'
    | 'protocolRejected'
    | 'protocolSucceeded'
    | 'registered'
    | 'releasePending'
    | 'releasePendingLate'
    | 'resolvedByOperator'
    | 'selected'
    | 'serviceAccepted';
  /**
   * Original target evidence as it was retained.
   */
  target_snapshot: {
    format: 'resolved-control.1';
    resolution: {
      association: {
        configEpoch: string;
        sessionEpoch: string;
      };
      channelId: number;
      channelName: string;
      deviceId: number;
      deviceName: string;
      driverArtifact: {
        bootContract: string;
        checksum: string;
        driverType: string;
        osArch: 0 | 1 | 2;
        osType: 0 | 1 | 2;
        sdkVersion: string;
        size: number;
        version: string;
      };
      protocolBinding: null | {
        authorityId: string;
        footprints: (
          | {
              endExclusive: string;
              kind: 'range';
              space: string;
              start: string;
            }
          | {
              key: string;
              kind: 'object';
              space: string;
            }
          | {
              kind: 'wholeAuthority';
            }
        )[];
        requiresRelease: boolean;
        requiresTermination: boolean;
      };
      target:
        | {
            input: {
              actionId: number;
              actionName: string;
              arguments: {
                key: string;
                position: number;
                value:
                  | {
                      encoding: 'protocol';
                      value: JsonValue;
                    }
                  | {
                      encoding: 'scalar';
                      value:
                        | {
                            dataType: 0;
                            value: boolean;
                          }
                        | {
                            dataType: 1 | 2 | 3 | 4 | 5 | 6;
                            value: number;
                          }
                        | {
                            dataType: 7 | 13 | 14;
                            value: string;
                          }
                        | {
                            dataType: 8;
                            value: string;
                          }
                        | {
                            dataType: 9 | 10;
                            value: number;
                          }
                        | {
                            dataType: 11;
                            value: string;
                          }
                        | {
                            dataType: 12;
                            value: string;
                          };
                    };
              }[];
              binding: {
                effect:
                  | {
                      kind: 'authority';
                    }
                  | {
                      kind: 'nodes';
                      nodes: string[];
                    };
                output_limit: number;
                signature: {
                  declaration: string;
                  defaults: {
                    name: string;
                    value: JsonValue;
                  }[];
                  inputs: {
                    data_type: null | number;
                    dimensions: number[];
                    name: string;
                    optional: boolean;
                    type_id: string;
                    value_rank: number;
                  }[];
                  method_id: string;
                  object_id: string;
                  outputs: {
                    data_type: null | number;
                    dimensions: number[];
                    name: string;
                    optional: boolean;
                    type_id: string;
                    value_rank: number;
                  }[];
                  server_uri: string;
                  types: {
                    base_type_id: string;
                    definition:
                      | {
                          data_type: number;
                          kind: 'scalar';
                        }
                      | {
                          encoding_id: string;
                          fields: {
                            field: {
                              data_type: null | number;
                              dimensions: number[];
                              name: string;
                              optional: boolean;
                              type_id: string;
                              value_rank: number;
                            };
                            max_string_length: number;
                          }[];
                          kind: 'structure';
                          optional_fields: boolean;
                        }
                      | {
                          kind: 'enumeration';
                          literals: {
                            name: string;
                            value: number;
                          }[];
                        };
                    name: string;
                    type_id: string;
                  }[];
                };
              };
              command: string;
            };
            kind: 'method';
          }
        | {
            input: {
              actionId: number;
              actionName: string;
              command: string;
              parameters: {
                key: string;
                logical:
                  | {
                      dataType: 0;
                      value: boolean;
                    }
                  | {
                      dataType: 1 | 2 | 3 | 4 | 5 | 6;
                      value: number;
                    }
                  | {
                      dataType: 7 | 13 | 14;
                      value: string;
                    }
                  | {
                      dataType: 8;
                      value: string;
                    }
                  | {
                      dataType: 9 | 10;
                      value: number;
                    }
                  | {
                      dataType: 11;
                      value: string;
                    }
                  | {
                      dataType: 12;
                      value: string;
                    };
                wire:
                  | {
                      dataType: 0;
                      value: boolean;
                    }
                  | {
                      dataType: 1 | 2 | 3 | 4 | 5 | 6;
                      value: number;
                    }
                  | {
                      dataType: 7 | 13 | 14;
                      value: string;
                    }
                  | {
                      dataType: 8;
                      value: string;
                    }
                  | {
                      dataType: 9 | 10;
                      value: number;
                    }
                  | {
                      dataType: 11;
                      value: string;
                    }
                  | {
                      dataType: 12;
                      value: string;
                    };
              }[];
            };
            kind: 'parameter_action';
          }
        | {
            input: {
              logical:
                | {
                    dataType: 0;
                    value: boolean;
                  }
                | {
                    dataType: 1 | 2 | 3 | 4 | 5 | 6;
                    value: number;
                  }
                | {
                    dataType: 7 | 13 | 14;
                    value: string;
                  }
                | {
                    dataType: 8;
                    value: string;
                  }
                | {
                    dataType: 9 | 10;
                    value: number;
                  }
                | {
                    dataType: 11;
                    value: string;
                  }
                | {
                    dataType: 12;
                    value: string;
                  };
              pointId: number;
              pointKey: string;
              pointName: string;
              wire:
                | {
                    dataType: 0;
                    value: boolean;
                  }
                | {
                    dataType: 1 | 2 | 3 | 4 | 5 | 6;
                    value: number;
                  }
                | {
                    dataType: 7 | 13 | 14;
                    value: string;
                  }
                | {
                    dataType: 8;
                    value: string;
                  }
                | {
                    dataType: 9 | 10;
                    value: number;
                  }
                | {
                    dataType: 11;
                    value: string;
                  }
                | {
                    dataType: 12;
                    value: string;
                  };
            };
            kind: 'point';
          };
    };
    userAuthorization: null | {
      credentialGeneration: string;
      sessionId: string;
      userId: number;
    };
  };
  /**
   * Last durable change.
   */
  updated_at: string;
}
/**
 * Complete physical exclusion scope.
 */
export interface ControlBindingView {
  authority_id: string;
  footprints: ControlFootprintView[];
  requires_release: boolean;
  requires_termination: boolean;
}
