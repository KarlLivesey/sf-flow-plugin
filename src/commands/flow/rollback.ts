/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import type { Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { FlowRollbackService } from '../../services/flow-rollback-service.js';
import { readFlowSnapshot } from '../../services/flow-snapshot-reader.js';
import { ToolingFlowDefinitionGateway } from '../../services/tooling-flow-definition-gateway.js';
import type { FlowRollbackEntry, FlowRollbackResult } from '../../types/flow-rollback.js';
import { createFlowCommandContext } from '../../utils/flow-command.js';
import { documentFlags } from '../../utils/flow-document-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.rollback');

export interface RollbackFlagValues {
  snapshot: string;
  'api-name': string[] | undefined;
  all: boolean | undefined;
  'target-org': Org | undefined;
  'if-active-version': number | undefined;
  'api-version': string | undefined;
  'dry-run': boolean;
  'deactivate-new'?: boolean;
}

function outcomeMessage(flow: FlowRollbackEntry, dryRun: boolean): string {
  if (flow.previousActiveVersion === flow.activeVersion) {
    return messages.getMessage('info.unchanged');
  }
  if (flow.activeVersion === null) {
    return messages.getMessage(dryRun ? 'info.planned-deactivation' : 'info.deactivated');
  }
  return messages.getMessage(dryRun ? 'info.planned' : 'info.reactivated');
}

export default class FlowRollback extends SfCommand<FlowRollbackResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    snapshot: Flags.file({ required: true, exists: true, summary: messages.getMessage('flags.snapshot.summary') }),
    'api-name': Flags.string({
      char: 'n',
      multiple: true,
      exactlyOne: ['api-name', 'all'],
      summary: messages.getMessage('flags.api-name.summary'),
    }),
    all: Flags.boolean({ exactlyOne: ['api-name', 'all'], summary: messages.getMessage('flags.all.summary') }),
    'deactivate-new': Flags.boolean({
      // One of --api-name and --all is always required, so this also means --all.
      exclusive: ['api-name', 'if-active-version'],
      summary: messages.getMessage('flags.deactivate-new.summary'),
    }),
    'target-org': documentFlags['target-org'],
    'if-active-version': Flags.integer({ summary: messages.getMessage('flags.if-active-version.summary') }),
    'api-version': documentFlags['api-version'],
    'dry-run': Flags.boolean({ default: false, summary: messages.getMessage('flags.dry-run.summary') }),
  };

  public async run(): Promise<FlowRollbackResult> {
    const flags = await this.parseFlags();
    const snapshot = await readFlowSnapshot(flags.snapshot);
    const { connection, targetOrg } = createFlowCommandContext(flags);
    const expected = flags['if-active-version'];
    const result = await withFlowProgress(this.spinner, 'rollback', async (progress) =>
      new FlowRollbackService(new ToolingFlowDefinitionGateway(connection)).rollback(
        snapshot,
        {
          apiNames: flags['api-name'] ?? [],
          targetOrg,
          dryRun: flags['dry-run'],
          ...(flags['deactivate-new'] === true ? { deactivateNew: true } : {}),
          ...(expected === undefined ? {} : { expectedActiveVersion: expected }),
        },
        progress
      )
    );
    this.writeResult(result);
    return result;
  }

  public async parseFlags(): Promise<RollbackFlagValues> {
    return (await this.parse(FlowRollback)).flags;
  }

  private writeResult(result: FlowRollbackResult): void {
    if (result.skipped.length > 0) {
      this.warn(messages.getMessage('warnings.skipped', [result.skipped.join(', ')]));
    }
    this.table({
      title: messages.getMessage(result.dryRun ? 'info.dry-run' : 'info.title'),
      data: result.flows.map((flow) => ({
        flow: flow.flow,
        from: flow.previousActiveVersion ?? '-',
        to: flow.activeVersion ?? '-',
        result: outcomeMessage(flow, result.dryRun),
      })),
      columns: [
        { key: 'flow', name: 'Flow' },
        { key: 'from', name: 'Active before' },
        { key: 'to', name: 'Active after' },
        { key: 'result', name: 'Result' },
      ],
    });
  }
}
