/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import type { Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { FlowAuditService } from '../../services/flow-audit-service.js';
import { ToolingFlowApiVersionGateway } from '../../services/tooling-flow-api-version-gateway.js';
import { ToolingFlowDefinitionGateway } from '../../services/tooling-flow-definition-gateway.js';
import type { DurationFlag } from '../../types/flags.js';
import type { FlowAuditIssueCode, FlowAuditRequest, FlowAuditResult } from '../../types/flow.js';
import { createFlowCommandContext } from '../../utils/flow-command.js';
import { validateFlowApiName, validateNamespace } from '../../utils/flow-name-validation.js';
import { withFlowProgress } from '../../utils/flow-progress.js';
import { qualifiedFlowName } from '../../utils/flow-state.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.audit');

const ISSUES: FlowAuditIssueCode[] = [
  'ActiveVersionBehindLatest',
  'ApiVersionBelowMinimum',
  'DraftVersionsPresent',
  'NoActiveVersion',
  'ObsoleteVersionsPresent',
];

export interface AuditFlagValues {
  'target-org': Org | undefined;
  'api-name': string[] | undefined;
  type: string[] | undefined;
  namespace: string | undefined;
  'fail-on-findings': boolean;
  'max-inactive-versions': number;
  'min-api-version': number | undefined;
  issue: FlowAuditIssueCode[] | undefined;
  'older-than': { days: number } | undefined;
  'api-version': string | undefined;
}

function createRequest(flags: AuditFlagValues, targetOrg: string): FlowAuditRequest {
  const apiNames = flags['api-name'] ?? [];
  apiNames.forEach(validateFlowApiName);
  return {
    targetOrg,
    apiNames,
    types: flags.type ?? [],
    ...(flags.namespace === undefined ? {} : { namespace: flags.namespace }),
    maxInactiveVersions: flags['max-inactive-versions'],
    ...(flags['min-api-version'] === undefined ? {} : { minApiVersion: flags['min-api-version'] }),
    ...(flags.issue === undefined ? {} : { issues: flags.issue }),
    ...(flags['older-than'] === undefined ? {} : { olderThanDays: flags['older-than'].days }),
  };
}

export default class FlowAudit extends SfCommand<FlowAuditResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');

  public static override readonly flags = {
    'target-org': Flags.requiredOrg({
      char: 'o',
      required: false,
      summary: messages.getMessage('flags.target-org.summary'),
    }),
    'api-name': Flags.string({
      char: 'n',
      multiple: true,
      summary: messages.getMessage('flags.api-name.summary'),
    }),
    type: Flags.string({
      multiple: true,
      summary: messages.getMessage('flags.type.summary'),
    }),
    namespace: Flags.string({
      summary: messages.getMessage('flags.namespace.summary'),
    }),
    'fail-on-findings': Flags.boolean({
      default: false,
      summary: messages.getMessage('flags.fail-on-findings.summary'),
    }),
    'max-inactive-versions': Flags.integer({
      default: 0,
      min: 0,
      summary: messages.getMessage('flags.max-inactive-versions.summary'),
    }),
    'min-api-version': Flags.integer({
      summary: messages.getMessage('flags.min-api-version.summary'),
    }),
    issue: Flags.custom<FlowAuditIssueCode>({
      multiple: true,
      options: ISSUES,
      summary: messages.getMessage('flags.issue.summary'),
    })(),
    'older-than': Flags.duration({
      unit: 'days',
      summary: messages.getMessage('flags.older-than.summary'),
    }) as DurationFlag,
    'api-version': Flags.orgApiVersion({
      summary: messages.getMessage('flags.api-version.summary'),
    }),
  };

  public async run(): Promise<FlowAuditResult> {
    const flags = await this.parseFlags();
    if (flags.namespace !== undefined) {
      validateNamespace(flags.namespace);
    }
    const context = createFlowCommandContext(flags);
    const service = new FlowAuditService(
      new ToolingFlowDefinitionGateway(context.connection),
      undefined,
      new ToolingFlowApiVersionGateway(context.connection)
    );
    const result = await withFlowProgress(this.spinner, 'audit', async (progress) =>
      service.audit(createRequest(flags, context.targetOrg), progress)
    );
    this.writeHumanOutput(result);
    if (flags['fail-on-findings'] && result.flowsWithIssues > 0) {
      process.exitCode = 1;
    }
    return result;
  }

  public async parseFlags(): Promise<AuditFlagValues> {
    const { flags } = await this.parse(FlowAudit);
    return flags;
  }

  private writeHumanOutput(result: FlowAuditResult): void {
    this.table({
      title: messages.getMessage('info.title', [result.flowsWithIssues, result.definitionsScanned]),
      data: result.flows.map((flow) => ({
        name: qualifiedFlowName(flow.apiName, flow.namespace),
        activeVersion: flow.activeVersion ?? '-',
        latestVersion: flow.latestVersion ?? '-',
        draftVersions: flow.draftVersions,
        obsoleteVersions: flow.obsoleteVersions,
        apiVersion: flow.apiVersion?.toFixed(1) ?? '-',
        issues: flow.issues.join(', '),
      })),
      columns: [
        { key: 'name', name: 'Flow' },
        { key: 'activeVersion', name: 'Active' },
        { key: 'latestVersion', name: 'Latest' },
        { key: 'draftVersions', name: 'Draft' },
        { key: 'obsoleteVersions', name: 'Obsolete' },
        ...(result.minApiVersion === null ? [] : [{ key: 'apiVersion' as const, name: 'API version' }]),
        { key: 'issues', name: 'Issues' },
      ],
    });
  }
}
