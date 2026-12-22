/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { inspectFlowTriggerOrder } from '../../services/flow-trigger-order-service.js';
import type { FlowOrderBasis, FlowTriggerEvent, FlowTriggerOrderResult } from '../../types/flow-trigger-order.js';
import {
  activeVersionFlag,
  commandDocuments,
  documentFlags,
  validateDocumentFlags,
} from '../../utils/flow-document-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';
import { FLOW_TRIGGER_EVENTS } from '../../utils/flow-trigger-order.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.trigger-order');

const BASIS_MESSAGES: Readonly<Record<FlowOrderBasis, string>> = {
  'trigger-order': messages.getMessage('info.trigger-order'),
  'api-name': messages.getMessage('info.api-name'),
  'activation-date': messages.getMessage('info.activation-date'),
  'later-paths': messages.getMessage('info.later-paths'),
};

export default class FlowTriggerOrder extends SfCommand<FlowTriggerOrderResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    'source-dir': documentFlags['source-dir'],
    'target-org': documentFlags['target-org'],
    'api-version': documentFlags['api-version'],
    'flow-version': activeVersionFlag,
    object: Flags.string({ multiple: true, summary: messages.getMessage('flags.object.summary') }),
    event: Flags.custom<FlowTriggerEvent>({
      multiple: true,
      options: FLOW_TRIGGER_EVENTS,
      summary: messages.getMessage('flags.event.summary'),
    })(),
    'fail-on-unordered': Flags.boolean({
      default: false,
      summary: messages.getMessage('flags.fail-on-unordered.summary'),
    }),
  };

  public async run(): Promise<FlowTriggerOrderResult> {
    const { flags } = await this.parse(FlowTriggerOrder);
    validateDocumentFlags(this.argv);
    const result = await withFlowProgress(this.spinner, 'trigger-order', async (progress) =>
      inspectFlowTriggerOrder(await commandDocuments(flags, progress, { skipInactive: true }), {
        objects: flags.object ?? [],
        events: flags.event ?? [],
      })
    );
    this.report(result);
    if (flags['fail-on-unordered'] && result.unorderedGroups > 0) {
      process.exitCode = 1;
    }
    return result;
  }

  private report(result: FlowTriggerOrderResult): void {
    this.table({
      title: messages.getMessage('info.title', [result.recordTriggeredFlows, result.flowsScanned]),
      data: result.groups.flatMap(({ object, event, phase, flows }) =>
        flows.map((flow) => ({
          runs: `${object} ${event}, ${phase}`,
          position: flow.position ?? '?',
          flow: flow.flow,
          status: flow.status,
          triggerOrder: flow.triggerOrder ?? '-',
          decidedBy: BASIS_MESSAGES[flow.basis],
        }))
      ),
      columns: [
        { key: 'runs', name: 'Runs on' },
        { key: 'position', name: 'Position' },
        { key: 'flow', name: 'Flow' },
        { key: 'status', name: 'Status' },
        { key: 'triggerOrder', name: 'Trigger order' },
        { key: 'decidedBy', name: 'Decided by' },
      ],
    });
    if (result.unorderedGroups > 0) {
      this.warn(messages.getMessage('warnings.unordered', [result.unorderedGroups]));
    }
    if (result.unrecognised.length > 0) {
      this.warn(messages.getMessage('warnings.unrecognised', [result.unrecognised.join(', ')]));
    }
  }
}
