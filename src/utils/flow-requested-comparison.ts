/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowCompareRequest, FlowComparisonChange, JsonObject } from '../types/flow-analysis.js';
import type { FlowRunModeChange } from '../types/flow-run-mode.js';
import { compareFlowMetadata } from './flow-metadata-diff.js';
import { flowRunModeChange } from './flow-run-mode.js';

export interface RequestedComparison {
  changes: FlowComparisonChange[];
  runModeChange?: FlowRunModeChange;
}

function ignoredPath(path: string, ignored: ReadonlyArray<string>): boolean {
  return ignored.some(
    (candidate) => path === candidate || path.startsWith(`${candidate}.`) || path.startsWith(`${candidate}[`)
  );
}

/** A run-mode change is reported whatever --only selects, because it changes what the Flow can read and write. */
function requestedRunModeChange(
  request: FlowCompareRequest,
  metadata: { from: JsonObject; to: JsonObject }
): FlowRunModeChange | undefined {
  return request.interfaceOnly === true || ignoredPath('$.runInMode', request.ignorePaths)
    ? undefined
    : flowRunModeChange(metadata.from, metadata.to);
}

/** Apply the comparison options shared by org versions and local source. */
export function compareRequestedMetadata(
  request: FlowCompareRequest,
  metadata: { from: JsonObject; to: JsonObject },
  includeStatus: boolean
): RequestedComparison {
  const changes = compareFlowMetadata(metadata.from, metadata.to, {
    scopes: request.scopes,
    interfaceOnly: request.interfaceOnly === true,
    ignoreEndElements: request.ignoreEndElements === true,
    ignoreOrder: request.ignoreOrder,
    includeStatus,
  }).filter((change) => !ignoredPath(change.path, request.ignorePaths));
  const runModeChange = requestedRunModeChange(request, metadata);
  return { changes, ...(runModeChange === undefined ? {} : { runModeChange }) };
}

function changeCount(changes: ReadonlyArray<FlowComparisonChange>, kind: FlowComparisonChange['kind']): number {
  return changes.filter((change) => change.kind === kind).length;
}

/** The result fields that depend only on the request options and the changes found. */
export function comparisonOutcome(
  request: FlowCompareRequest,
  comparison: RequestedComparison
): RequestedComparison & {
  interfaceOnly?: boolean;
  ignoreEndElements?: boolean;
  added: number;
  removed: number;
  changed: number;
  different: boolean;
} {
  const { changes } = comparison;
  return {
    ...(request.interfaceOnly === true ? { interfaceOnly: true } : {}),
    ...(request.ignoreEndElements === true ? { ignoreEndElements: true } : {}),
    ...comparison,
    added: changeCount(changes, 'added'),
    removed: changeCount(changes, 'removed'),
    changed: changeCount(changes, 'changed'),
    different: changes.length > 0,
  };
}
