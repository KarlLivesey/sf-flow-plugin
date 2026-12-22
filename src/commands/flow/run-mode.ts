/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { inspectFlowRunModes } from '../../services/flow-run-mode-service.js';
import type { FlowRunContext, FlowRunModeResult } from '../../types/flow-run-mode.js';
import {
  activeVersionFlag,
  commandDocuments,
  documentFlags,
  validateDocumentFlags,
} from '../../utils/flow-document-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';
import { FLOW_RUN_CONTEXTS } from '../../utils/flow-run-mode.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.run-mode');

/** An unrecognised mode is listed too, so a mode added by a later release cannot go unnoticed. */
const DEFAULT_CONTEXTS: FlowRunContext[] = ['system-without-sharing', 'system-with-sharing', 'unknown'];

export default class FlowRunMode extends SfCommand<FlowRunModeResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    ...documentFlags,
    'flow-version': activeVersionFlag,
    context: Flags.custom<FlowRunContext>({
      multiple: true,
      options: FLOW_RUN_CONTEXTS,
      summary: messages.getMessage('flags.context.summary'),
    })(),
    'explicit-only': Flags.boolean({ default: false, summary: messages.getMessage('flags.explicit-only.summary') }),
    'fail-on-match': Flags.boolean({ default: false, summary: messages.getMessage('flags.fail-on-match.summary') }),
  };

  public async run(): Promise<FlowRunModeResult> {
    const { flags } = await this.parse(FlowRunMode);
    validateDocumentFlags(this.argv);
    const result = await withFlowProgress(this.spinner, 'run-mode', async (progress) =>
      inspectFlowRunModes(await commandDocuments(flags, progress, { skipInactive: true }), {
        contexts: flags.context ?? DEFAULT_CONTEXTS,
        explicitOnly: flags['explicit-only'],
      })
    );
    this.table({
      title: messages.getMessage('info.title', [result.flows.length, result.flowsScanned]),
      data: result.flows.map((flow) => ({
        ...flow,
        version: flow.version ?? '-',
        trigger: flow.triggerType ?? '-',
      })),
      columns: [
        { key: 'flow', name: 'Flow' },
        { key: 'version', name: 'Version' },
        { key: 'processType', name: 'Type' },
        { key: 'trigger', name: 'Trigger' },
        { key: 'runInMode', name: 'Run mode' },
        { key: 'context', name: 'Context' },
      ],
    });
    if (flags['fail-on-match'] && result.flows.length > 0) {
      process.exitCode = 1;
    }
    return result;
  }
}
