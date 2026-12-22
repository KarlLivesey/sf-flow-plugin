/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { JsonObject } from '../types/flow-analysis.js';
import type { FlowRunContext, FlowRunModeChange, FlowRunModeState } from '../types/flow-run-mode.js';
import { jsonObject } from './flow-metadata-locations.js';

export const FLOW_RUN_CONTEXTS: FlowRunContext[] = [
  'system-without-sharing',
  'system-with-sharing',
  'user',
  'launch-dependent',
  'unknown',
];

export const DEFAULT_RUN_MODE = 'DefaultMode';

const EXPLICIT_CONTEXTS: Readonly<Record<string, FlowRunContext>> = {
  SystemModeWithoutSharing: 'system-without-sharing',
  SystemModeWithSharing: 'system-with-sharing',
  UserMode: 'user',
};

/** Salesforce launches these Flows itself, in system context without sharing unless the Flow sets a mode. */
const SYSTEM_TRIGGERS = new Set([
  'PlatformEvent',
  'RecordAfterSave',
  'RecordBeforeDelete',
  'RecordBeforeSave',
  'Scheduled',
]);

export function flowTriggerType(metadata: JsonObject): string | null {
  const triggerType = jsonObject(metadata.start) ? metadata.start.triggerType : undefined;
  return typeof triggerType === 'string' && triggerType !== 'None' ? triggerType : null;
}

export function flowRunMode(metadata: JsonObject): FlowRunModeState {
  const runInMode = typeof metadata.runInMode === 'string' ? metadata.runInMode : DEFAULT_RUN_MODE;
  if (runInMode !== DEFAULT_RUN_MODE) {
    return { runInMode, context: EXPLICIT_CONTEXTS[runInMode] ?? 'unknown' };
  }
  const triggerType = flowTriggerType(metadata);
  return {
    runInMode,
    context: triggerType !== null && SYSTEM_TRIGGERS.has(triggerType) ? 'system-without-sharing' : 'launch-dependent',
  };
}

export function flowRunModeChange(from: JsonObject, to: JsonObject): FlowRunModeChange | undefined {
  const before = flowRunMode(from);
  const after = flowRunMode(to);
  return before.runInMode === after.runInMode && before.context === after.context
    ? undefined
    : { from: before, to: after };
}
