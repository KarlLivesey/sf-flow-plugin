/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import type { Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { FlowInterviewsService } from '../../services/flow-interviews-service.js';
import { RestFlowInterviewGateway } from '../../services/rest-flow-interview-gateway.js';
import { ToolingFlowDefinitionGateway } from '../../services/tooling-flow-definition-gateway.js';
import type { DurationFlag } from '../../types/flags.js';
import type { FlowInterviewsResult, FlowInterviewStatus } from '../../types/flow-interview.js';
import { createFlowCommandContext } from '../../utils/flow-command.js';
import { documentFlags } from '../../utils/flow-document-command.js';
import {
  interviewColumns,
  interviewFlowName,
  interviewRows,
  interviewStatusFlag,
} from '../../utils/flow-interview-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.interviews');

export interface InterviewsFlagValues {
  'target-org': Org | undefined;
  'api-name': string[] | undefined;
  namespace: string | undefined;
  'flow-version': number[] | undefined;
  status: FlowInterviewStatus[] | undefined;
  'older-than': { days: number } | undefined;
  details: boolean;
  'api-version': string | undefined;
}

export default class FlowInterviews extends SfCommand<FlowInterviewsResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    'target-org': documentFlags['target-org'],
    'api-name': documentFlags['api-name'],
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
    details: Flags.boolean({ default: false, summary: messages.getMessage('flags.details.summary') }),
    'api-version': documentFlags['api-version'],
  };

  public async run(): Promise<FlowInterviewsResult> {
    const flags = await this.parseFlags();
    const { connection, targetOrg } = createFlowCommandContext(flags);
    const service = new FlowInterviewsService({
      flows: new ToolingFlowDefinitionGateway(connection),
      interviews: new RestFlowInterviewGateway(connection),
    });
    const request = {
      targetOrg,
      apiNames: flags['api-name'] ?? [],
      namespace: flags.namespace,
      flowVersions: flags['flow-version'] ?? [],
      statuses: flags.status ?? [],
      olderThanDays: flags['older-than']?.days,
    };
    const result = await withFlowProgress(this.spinner, 'interviews', async (progress) =>
      service.list(request, progress)
    );
    this.writeTables(result, flags.details);
    return result;
  }

  public async parseFlags(): Promise<InterviewsFlagValues> {
    return (await this.parse(FlowInterviews)).flags;
  }

  private writeTables(result: FlowInterviewsResult, details: boolean): void {
    if (result.total === 0) {
      this.log(messages.getMessage('info.none'));
      return;
    }
    this.table({
      title: messages.getMessage('info.title', [result.total, result.versions.length]),
      data: result.versions.map((version) => ({
        flow: interviewFlowName(version.flow),
        version: version.versionNumber ?? '-',
        status: version.versionStatus ?? '-',
        paused: version.paused,
        failed: version.failed,
        other: version.interviews - version.paused - version.failed,
        oldest: version.oldestDate,
      })),
      columns: [
        { key: 'flow', name: 'Flow' },
        { key: 'version', name: 'Version' },
        { key: 'status', name: 'Version status' },
        { key: 'paused', name: 'Paused' },
        { key: 'failed', name: 'Failed' },
        { key: 'other', name: 'Other' },
        { key: 'oldest', name: 'Longest wait since' },
      ],
    });
    if (details) {
      this.table({ data: interviewRows(result.interviews), columns: interviewColumns });
    }
  }
}
