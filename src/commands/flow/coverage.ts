/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import type { Org } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { FlowCoverageService } from '../../services/flow-coverage-service.js';
import { ToolingFlowCoverageGateway } from '../../services/tooling-flow-coverage-gateway.js';
import { ToolingFlowDefinitionGateway } from '../../services/tooling-flow-definition-gateway.js';
import type { FlowCoverageResult } from '../../types/flow-coverage.js';
import { createFlowCommandContext } from '../../utils/flow-command.js';
import { documentFlags } from '../../utils/flow-document-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.coverage');

export interface CoverageFlagValues {
  'api-name': string[] | undefined;
  namespace: string | undefined;
  'target-org': Org | undefined;
  'api-version': string | undefined;
  'min-coverage': number;
}

export default class FlowCoverage extends SfCommand<FlowCoverageResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    'api-name': documentFlags['api-name'],
    namespace: documentFlags.namespace,
    'target-org': documentFlags['target-org'],
    'api-version': documentFlags['api-version'],
    'min-coverage': Flags.integer({
      default: 0,
      min: 0,
      max: 100,
      summary: messages.getMessage('flags.min-coverage.summary'),
    }),
  };

  public async run(): Promise<FlowCoverageResult> {
    const flags = await this.parseFlags();
    const { connection, targetOrg } = createFlowCommandContext(flags);
    const service = new FlowCoverageService(
      new ToolingFlowDefinitionGateway(connection),
      new ToolingFlowCoverageGateway(connection)
    );
    const result = await withFlowProgress(this.spinner, 'coverage', async (progress) =>
      service.measure(
        {
          apiNames: flags['api-name'] ?? [],
          namespace: flags.namespace,
          targetOrg,
          minimumCoverage: flags['min-coverage'],
        },
        progress
      )
    );
    this.writeWarnings(result);
    this.writeTable(result);
    if (result.flowsBelowMinimum > 0) {
      process.exitCode = 1;
    }
    return result;
  }

  public async parseFlags(): Promise<CoverageFlagValues> {
    return (await this.parse(FlowCoverage)).flags;
  }

  private writeWarnings(result: FlowCoverageResult): void {
    const stale = result.flows.filter((flow) => flow.staleTests > 0).length;
    if (stale > 0) {
      this.warn(messages.getMessage('warnings.stale', [stale]));
    }
    if (result.flowsMeasured > 0 && result.flowsWithoutTests === result.flowsMeasured) {
      this.warn(messages.getMessage('warnings.no-coverage'));
    }
    if (result.screenFlowsSkipped.length > 0) {
      this.warn(messages.getMessage('warnings.screen-flows', [result.screenFlowsSkipped.length]));
    }
  }

  private writeTable(result: FlowCoverageResult): void {
    this.table({
      title: messages.getMessage('info.title', [result.flowsMeasured, result.flowsWithoutTests]),
      data: result.flows.map((flow) => ({
        flow: flow.flow,
        coverage: `${flow.coverage}% (${flow.coveredElements}/${flow.elements})`,
        tests: flow.tests.length,
        status: flow.belowMinimum ? messages.getMessage('info.below-minimum') : '-',
        paths: flow.uncoveredPaths
          .map(({ source, target, label }) => `${source} → ${target}${label === null ? '' : ` (${label})`}`)
          .join('\n'),
      })),
      columns: [
        { key: 'flow', name: 'Flow' },
        { key: 'coverage', name: 'Coverage' },
        { key: 'tests', name: 'Tests' },
        { key: 'status', name: 'Status' },
        { key: 'paths', name: 'Untested paths' },
      ],
    });
  }
}
