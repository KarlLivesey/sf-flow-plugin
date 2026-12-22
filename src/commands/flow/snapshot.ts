/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import type { Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';
import type { FlowSnapshotResult } from '../../types/flow-snapshot.js';
import type { FlowComparisonVersionSelector } from '../../types/flow-analysis.js';
import { flowInputInvalid } from '../../errors/flow-errors.js';
import { loadVersionDocuments, selectOrgVersions } from '../../services/flow-document-service.js';
import { saveFlowSnapshot } from '../../services/flow-snapshot-service.js';
import { ToolingFlowDefinitionGateway } from '../../services/tooling-flow-definition-gateway.js';
import { createFlowCommandContext } from '../../utils/flow-command.js';
import { documentFlags } from '../../utils/flow-document-command.js';
import { withFlowProgress, type FlowProgressReporter } from '../../utils/flow-progress.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.snapshot');

export interface SnapshotFlagValues {
  'api-name': string[] | undefined;
  namespace: string | undefined;
  'flow-version': FlowComparisonVersionSelector;
  'target-org': Org | undefined;
  'api-version': string | undefined;
  'output-dir': string;
  'skip-inactive'?: boolean;
}

async function capture(flags: SnapshotFlagValues, progress: FlowProgressReporter): Promise<FlowSnapshotResult> {
  const skipInactive = flags['skip-inactive'] === true;
  if (skipInactive && flags['flow-version'] !== 'active') {
    throw flowInputInvalid(messages.getMessage('errors.skip-inactive'));
  }
  const { targetOrg, connection } = createFlowCommandContext(flags);
  const selection = {
    apiNames: flags['api-name'] ?? [],
    namespace: flags.namespace,
    version: flags['flow-version'],
    targetOrg,
    skipInactive,
  };
  const gateway = new ToolingFlowDefinitionGateway(connection);
  const { versions, inactiveFlows } = await selectOrgVersions(gateway, selection, progress);
  const documents = await loadVersionDocuments(gateway, { versions, targetOrg }, progress);
  progress('writing-files', flags['output-dir'] + ' (' + String(documents.length) + ' Flows)');
  return saveFlowSnapshot(documents, { ...selection, inactiveFlows }, flags['output-dir']);
}

export default class FlowSnapshot extends SfCommand<FlowSnapshotResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    'api-name': documentFlags['api-name'],
    namespace: documentFlags.namespace,
    'flow-version': documentFlags['flow-version'],
    'target-org': documentFlags['target-org'],
    'api-version': documentFlags['api-version'],
    'output-dir': Flags.directory({
      required: true,
      summary: messages.getMessage('flags.output-dir.summary'),
    }),
    'skip-inactive': Flags.boolean({
      exclusive: ['api-name'],
      summary: messages.getMessage('flags.skip-inactive.summary'),
    }),
  };

  public async run(): Promise<FlowSnapshotResult> {
    const flags = await this.parseFlags();
    const result = await withFlowProgress(this.spinner, 'snapshot', async (progress) => capture(flags, progress));
    this.table({
      title: 'Snapshot: ' + flags['output-dir'],
      data: result.flows.map((flow) => ({ ...flow })),
      columns: [
        { key: 'file', name: 'Flow file' },
        { key: 'version', name: 'Version' },
        { key: 'status', name: 'Status' },
      ],
    });
    if (result.inactiveFlows !== undefined && result.inactiveFlows.length > 0) {
      this.log(messages.getMessage('info.inactive', [result.inactiveFlows.length]));
    }
    return result;
  }

  public async parseFlags(): Promise<SnapshotFlagValues> {
    return (await this.parse(FlowSnapshot)).flags;
  }
}
