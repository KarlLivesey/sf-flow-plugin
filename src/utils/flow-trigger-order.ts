/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { JsonObject } from '../types/flow-analysis.js';
import type {
  FlowOrderBasis,
  FlowTriggerEvent,
  FlowTriggerOrderEntry,
  FlowTriggerPhase,
} from '../types/flow-trigger-order.js';
import { withoutEndMetadata } from './flow-end-elements.js';
import { jsonObject } from './flow-metadata-locations.js';
import { flowTriggerType } from './flow-run-mode.js';

export const FLOW_TRIGGER_EVENTS: FlowTriggerEvent[] = ['create', 'update', 'delete'];
export const FLOW_TRIGGER_PHASES: FlowTriggerPhase[] = ['before-save', 'before-delete', 'after-save'];

/** Flows without a value run after this one and before any higher value. */
const LAST_EARLY_TRIGGER_ORDER = 1000;

const PHASES: ReadonlyMap<string, FlowTriggerPhase> = new Map([
  ['RecordBeforeSave', 'before-save'],
  ['RecordBeforeDelete', 'before-delete'],
  ['RecordAfterSave', 'after-save'],
]);

const EVENTS: ReadonlyMap<string, FlowTriggerEvent[]> = new Map([
  ['Create', ['create']],
  ['Update', ['update']],
  ['CreateAndUpdate', ['create', 'update']],
  ['Delete', ['delete']],
]);

export interface FlowRecordTrigger {
  object: string | null;
  phase: FlowTriggerPhase;
  events: FlowTriggerEvent[];
  triggerOrder: number | null;
  /** The Flow has scheduled or asynchronous paths and nothing on the path that runs immediately. */
  laterPathsOnly: boolean;
}

export interface OrderedFlow {
  apiName: string;
  flow: string;
  version: number | null;
  status: string;
  trigger: FlowRecordTrigger;
}

function triggerEvents(start: JsonObject, phase: FlowTriggerPhase): FlowTriggerEvent[] {
  if (phase === 'before-delete') {
    return ['delete'];
  }
  return typeof start.recordTriggerType === 'string' ? EVENTS.get(start.recordTriggerType) ?? [] : [];
}

function hasLaterPathsOnly(metadata: JsonObject): boolean {
  const { start, startElementReference } = withoutEndMetadata(metadata);
  return (
    jsonObject(start) &&
    Array.isArray(start.scheduledPaths) &&
    start.scheduledPaths.length > 0 &&
    !jsonObject(start.connector) &&
    typeof startElementReference !== 'string'
  );
}

/** Undefined when the Flow is not record-triggered. */
export function flowRecordTrigger(metadata: JsonObject): FlowRecordTrigger | undefined {
  const phase = PHASES.get(flowTriggerType(metadata) ?? '');
  const { start, triggerOrder } = metadata;
  if (phase === undefined || !jsonObject(start)) {
    return undefined;
  }
  return {
    object: typeof start.object === 'string' ? start.object : null,
    phase,
    events: triggerEvents(start, phase),
    triggerOrder: typeof triggerOrder === 'number' ? triggerOrder : null,
    laterPathsOnly: hasLaterPathsOnly(metadata),
  };
}

function compareText(left: string, right: string): number {
  return left.localeCompare(right, 'en');
}

function compareApiNames(left: OrderedFlow, right: OrderedFlow): number {
  return compareText(left.apiName, right.apiName) || compareText(left.flow, right.flow);
}

function compareRunOrder(left: OrderedFlow, right: OrderedFlow): number {
  // Half a step past the early values puts Flows without a value between the two numbered ranges.
  const rank = ({ trigger }: OrderedFlow): number => trigger.triggerOrder ?? LAST_EARLY_TRIGGER_ORDER + 0.5;
  return rank(left) - rank(right) || compareApiNames(left, right);
}

function orderBasis({ trigger }: OrderedFlow, matching: number): FlowOrderBasis {
  if (trigger.triggerOrder === null) {
    return 'activation-date';
  }
  return matching > 1 ? 'api-name' : 'trigger-order';
}

/** Apply Salesforce's documented order to Flows that share an object, event and phase. */
export function orderTriggeredFlows(flows: ReadonlyArray<OrderedFlow>): FlowTriggerOrderEntry[] {
  const immediate = flows.filter(({ trigger }) => !trigger.laterPathsOnly).sort(compareRunOrder);
  const later = flows.filter(({ trigger }) => trigger.laterPathsOnly).sort(compareApiNames);
  const entry = (
    { flow, version, status, trigger }: OrderedFlow,
    placed: Pick<FlowTriggerOrderEntry, 'position' | 'basis'>
  ): FlowTriggerOrderEntry => ({ ...placed, flow, version, status, triggerOrder: trigger.triggerOrder });
  return [
    ...immediate.map((item, index) => {
      const matching = immediate.filter((other) => other.trigger.triggerOrder === item.trigger.triggerOrder).length;
      const undecided = item.trigger.triggerOrder === null && matching > 1;
      return entry(item, { position: undecided ? null : index + 1, basis: orderBasis(item, matching) });
    }),
    ...later.map((item) => entry(item, { position: null, basis: 'later-paths' })),
  ];
}
