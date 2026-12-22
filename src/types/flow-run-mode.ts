/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
export type FlowRunContext = 'system-without-sharing' | 'system-with-sharing' | 'user' | 'launch-dependent' | 'unknown';

export interface FlowRunModeState {
  runInMode: string;
  context: FlowRunContext;
}

export interface FlowRunModeChange {
  from: FlowRunModeState;
  to: FlowRunModeState;
}

export interface FlowRunModeEntry extends FlowRunModeState {
  flow: string;
  version: number | null;
  status: string;
  processType: string;
  triggerType: string | null;
}

export interface FlowRunModeResult {
  flowsScanned: number;
  contexts: FlowRunContext[];
  explicitOnly: boolean;
  flows: FlowRunModeEntry[];
}
