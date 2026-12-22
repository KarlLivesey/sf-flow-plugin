/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
export type FlowTriggerEvent = 'create' | 'update' | 'delete';
export type FlowTriggerPhase = 'before-save' | 'before-delete' | 'after-save';

/**
 * Why a Flow holds its position: its own value, a value shared with another Flow (API name decides), no value
 * (activation date decides, which metadata does not store), or only paths that run later.
 */
export type FlowOrderBasis = 'trigger-order' | 'api-name' | 'activation-date' | 'later-paths';

export interface FlowTriggerOrderEntry {
  /** Null when metadata cannot decide the position. */
  position: number | null;
  flow: string;
  version: number | null;
  status: string;
  triggerOrder: number | null;
  basis: FlowOrderBasis;
}

export interface FlowTriggerOrderGroup {
  object: string;
  event: FlowTriggerEvent;
  phase: FlowTriggerPhase;
  /** False when two or more Flows have no trigger order. */
  ordered: boolean;
  flows: FlowTriggerOrderEntry[];
}

export interface FlowTriggerOrderResult {
  flowsScanned: number;
  recordTriggeredFlows: number;
  unorderedGroups: number;
  groups: FlowTriggerOrderGroup[];
  /** Record-triggered Flows whose object or event could not be read. */
  unrecognised: string[];
}
