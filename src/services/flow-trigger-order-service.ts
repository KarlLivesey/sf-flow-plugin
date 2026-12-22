/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { FlowDocument } from '../types/flow-document.js';
import type { FlowTriggerEvent, FlowTriggerOrderGroup, FlowTriggerOrderResult } from '../types/flow-trigger-order.js';
import {
  FLOW_TRIGGER_EVENTS,
  FLOW_TRIGGER_PHASES,
  flowRecordTrigger,
  orderTriggeredFlows,
  type OrderedFlow,
} from '../utils/flow-trigger-order.js';

export interface FlowTriggerOrderFilter {
  objects: string[];
  events: FlowTriggerEvent[];
}

function triggeredFlow({ metadata, description }: FlowDocument): OrderedFlow[] {
  const trigger = flowRecordTrigger(metadata);
  return trigger === undefined
    ? []
    : [
        {
          apiName: description.apiName,
          flow: description.qualifiedName,
          version: description.versionNumber,
          status: description.status,
          trigger,
        },
      ];
}

function isRecognised({ trigger }: OrderedFlow): boolean {
  return trigger.object !== null && trigger.events.length > 0;
}

function objectGroups(
  object: string,
  flows: ReadonlyArray<OrderedFlow>,
  events: ReadonlyArray<FlowTriggerEvent>
): FlowTriggerOrderGroup[] {
  return events.flatMap((event) =>
    FLOW_TRIGGER_PHASES.flatMap((phase) => {
      const matching = flows.filter(
        ({ trigger }) => trigger.object === object && trigger.phase === phase && trigger.events.includes(event)
      );
      if (matching.length === 0) {
        return [];
      }
      const entries = orderTriggeredFlows(matching);
      const ordered = !entries.some((entry) => entry.position === null && entry.basis === 'activation-date');
      return [{ object, event, phase, ordered, flows: entries }];
    })
  );
}

/** Group record-triggered Flows by object, event and phase, in the order Salesforce runs them. */
export function inspectFlowTriggerOrder(
  documents: ReadonlyArray<FlowDocument>,
  filter: FlowTriggerOrderFilter
): FlowTriggerOrderResult {
  const wanted = new Set(filter.objects.map((object) => object.toLowerCase()));
  const triggered = documents.flatMap(triggeredFlow);
  const flows = triggered.filter(isRecognised);
  const objects = [...new Set(flows.flatMap(({ trigger }) => trigger.object ?? []))]
    .filter((object) => wanted.size === 0 || wanted.has(object.toLowerCase()))
    .sort((left, right) => left.localeCompare(right, 'en'));
  const events = FLOW_TRIGGER_EVENTS.filter((event) => filter.events.length === 0 || filter.events.includes(event));
  const groups = objects.flatMap((object) => objectGroups(object, flows, events));
  return {
    flowsScanned: documents.length,
    recordTriggeredFlows: triggered.length,
    unorderedGroups: groups.filter((group) => !group.ordered).length,
    groups,
    unrecognised: triggered.filter((flow) => !isRecognised(flow)).map((flow) => flow.flow),
  };
}
