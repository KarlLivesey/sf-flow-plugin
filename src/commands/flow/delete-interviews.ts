/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import type { Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { FlowDeleteInterviewsService } from '../../services/flow-delete-interviews-service.js';
import { RestFlowInterviewGateway } from '../../services/rest-flow-interview-gateway.js';
import { ToolingFlowDefinitionGateway } from '../../services/tooling-flow-definition-gateway.js';
import type { DurationFlag } from '../../types/flags.js';
import type { FlowDeleteInterviewsResult, FlowInterviewStatus } from '../../types/flow-interview.js';
import { createFlowCommandContext } from '../../utils/flow-command.js';
import { documentFlags } from '../../utils/flow-document-command.js';
import { interviewColumns, interviewRows, interviewStatusFlag } from '../../utils/flow-interview-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.delete-interviews');

export interface DeleteInterviewsFlagValues {
  'target-org': Org | undefined;
  'api-name': string | undefined;
  'interview-id': string[] | undefined;
  namespace: string | undefined;
  'flow-version': number[] | undefined;
  status: FlowInterviewStatus[] | undefined;
  'older-than': { days: number } | undefined;
  'dry-run': boolean;
  'api-version': string | undefined;
}

export default class FlowDeleteInterviews extends SfCommand<FlowDeleteInterviewsResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    'target-org': documentFlags['target-org'],
    'api-name': Flags.string({
      char: 'n',
      exactlyOne: ['api-name', 'interview-id'],
      summary: messages.getMessage('flags.api-name.summary'),
    }),
    'interview-id': Flags.salesforceId({
      multiple: true,
      length: 'both',
      startsWith: '0Fo',
      exclusive: ['namespace', 'flow-version', 'status', 'older-than'],
      summary: messages.getMessage('flags.interview-id.summary'),
    }),
    namespace: documentFlags.namespace,
    'flow-version': Flags.integer({
      multiple: true,
      summary: messages.getMessage('flags.flow-version.summary'),
    }),
    status: interviewStatusFlag(),
    'older-than': Flags.duration({
      unit: 'days',
      summary: messages.getMessage('flags.older-than.summary'),
    }) as DurationFlag,
    'dry-run': Flags.boolean({
      allowNo: true,
      default: true,
      summary: messages.getMessage('flags.dry-run.summary'),
    }),
    'api-version': documentFlags['api-version'],
  };

  public async run(): Promise<FlowDeleteInterviewsResult> {
    const flags = await this.parseFlags();
    const { connection, targetOrg } = createFlowCommandContext(flags);
    const service = new FlowDeleteInterviewsService({
      flows: new ToolingFlowDefinitionGateway(connection),
      interviews: new RestFlowInterviewGateway(connection),
    });
    const request = {
      targetOrg,
      apiNames: flags['api-name'] === undefined ? [] : [flags['api-name']],
      interviewIds: flags['interview-id'] ?? [],
      namespace: flags.namespace,
      flowVersions: flags['flow-version'] ?? [],
      statuses: flags.status ?? [],
      olderThanDays: flags['older-than']?.days,
      dryRun: flags['dry-run'],
    };
    const result = await withFlowProgress(this.spinner, 'delete-interviews', async (progress) =>
      service.deleteInterviews(request, progress)
    );
    this.writeHumanOutput(result);
    if (result.failures.length > 0) {
      process.exitCode = 1;
    }
    return result;
  }

  public async parseFlags(): Promise<DeleteInterviewsFlagValues> {
    return (await this.parse(FlowDeleteInterviews)).flags;
  }

  private writeHumanOutput(result: FlowDeleteInterviewsResult): void {
    const planned = result.plannedDeletions.length;
    if (planned > 0) {
      this.table({ data: interviewRows(result.plannedDeletions), columns: interviewColumns });
    }
    this.writeSkipped(result);
    this.writeOutcome(result, planned);
    result.failures.forEach(({ id, error }) => this.warn(messages.getMessage('warnings.failed', [id, error])));
  }

  private writeOutcome(result: FlowDeleteInterviewsResult, planned: number): void {
    if (planned === 0) {
      this.log(messages.getMessage('info.none'));
    } else if (result.dryRun) {
      this.log(messages.getMessage('info.dry-run', [planned]));
    } else {
      this.log(messages.getMessage('info.deleted', [result.deleted.length, planned]));
    }
    if (result.alreadyGone.length > 0) {
      this.log(messages.getMessage('info.already-gone', [result.alreadyGone.length]));
    }
  }

  private writeSkipped({ skippedActive, skippedRunning }: FlowDeleteInterviewsResult): void {
    if (skippedActive > 0) {
      this.warn(messages.getMessage('warnings.active', [skippedActive]));
    }
    if (skippedRunning > 0) {
      this.warn(messages.getMessage('warnings.running', [skippedRunning]));
    }
  }
}
