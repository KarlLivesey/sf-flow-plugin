/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { JsonObject, JsonValue } from '../types/flow-analysis.js';
import { jsonObject } from './flow-metadata-locations.js';
import { qualifiedFlowName } from './flow-state.js';

/** Resolve a stored Flow name: an unqualified name belongs to the caller's own namespace. */
export function calledFlowName(flowName: string, callerNamespace: string | null): string {
  return flowName.includes('__') ? flowName : qualifiedFlowName(flowName, callerNamespace);
}

function objects(value: JsonValue | undefined): JsonObject[] {
  return Array.isArray(value) ? value.filter(jsonObject) : [];
}

function text(value: JsonValue | undefined): string[] {
  return typeof value === 'string' && value.length > 0 ? [value] : [];
}

/** Actions name a Flow when a process launches it or an orchestration step runs it. */
function flowActions(actions: ReadonlyArray<JsonObject>): string[] {
  return actions
    .filter(({ actionType }) => typeof actionType === 'string' && /^(?:flow|step[A-Z].*)$/u.test(actionType))
    .flatMap(({ actionName }) => text(actionName));
}

export function calledFlows(metadata: JsonObject, namespace: string | null): string[] {
  const steps = objects(metadata.orchestratedStages).flatMap((stage) => objects(stage.stageSteps));
  const names = [
    ...objects(metadata.subflows).flatMap((subflow) => text(subflow.flowName)),
    ...flowActions([...objects(metadata.actionCalls), ...steps]),
  ];
  return [...new Set(names.map((name) => calledFlowName(name, namespace)))];
}

export interface FlowCallNode {
  name: string;
  calls: string[];
}

/** Find every transitive caller of the named Flows, each with its shortest path down to one of them. */
export function flowCallerPaths(
  flows: ReadonlyArray<FlowCallNode>,
  targets: ReadonlyArray<string>
): Map<string, string[]> {
  const paths = new Map(targets.map((name) => [name, [name]]));
  const queue = [...targets];
  for (const name of queue) {
    const path = paths.get(name) ?? [name];
    for (const caller of flows) {
      if (caller.calls.includes(name) && !paths.has(caller.name)) {
        paths.set(caller.name, [caller.name, ...path]);
        queue.push(caller.name);
      }
    }
  }
  targets.forEach((name) => paths.delete(name));
  return paths;
}
