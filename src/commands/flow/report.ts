/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { flowCheckFailed } from '../../errors/flow-errors.js';
import { reportFlowChanges } from '../../services/flow-report-service.js';
import { SalesforceCodeAnalyzerFlowService } from '../../services/salesforce-code-analyzer-flow-service.js';
import type { FlowCheckSeverity } from '../../types/flow-check.js';
import type { FlowReportResult } from '../../types/flow-report.js';
import { prepareSalesforceCodeAnalyzer } from '../../utils/flow-code-analyzer-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';
import { writeFlowReportFile } from '../../utils/flow-report-file.js';
import { renderFlowReport } from '../../utils/flow-report-renderer.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.report');

function shouldFail(result: FlowReportResult, severity: FlowCheckSeverity | undefined): boolean {
  return severity !== undefined && result.errors + (severity === 'warning' ? result.warnings : 0) > 0;
}

export default class FlowReport extends SfCommand<FlowReportResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    'source-dir': Flags.directory({
      required: true,
      exists: true,
      summary: messages.getMessage('flags.source-dir.summary'),
    }),
    base: Flags.string({ required: true, summary: messages.getMessage('flags.base.summary') }),
    lint: Flags.boolean({ default: true, allowNo: true, summary: messages.getMessage('flags.lint.summary') }),
    'fail-on': Flags.custom<FlowCheckSeverity>({
      options: ['warning', 'error'],
      summary: messages.getMessage('flags.fail-on.summary'),
    })(),
    'output-file': Flags.string({ summary: messages.getMessage('flags.output-file.summary') }),
    'no-prompt': Flags.boolean({ default: false, summary: messages.getMessage('flags.no-prompt.summary') }),
  };

  public async run(): Promise<FlowReportResult> {
    const { flags } = await this.parse(FlowReport);
    const analyzer = new SalesforceCodeAnalyzerFlowService();
    const prepare = async (): Promise<void> => prepareSalesforceCodeAnalyzer(this, analyzer, flags['no-prompt']);
    const result = await withFlowProgress(this.spinner, 'report', async (progress) =>
      reportFlowChanges({
        sourceDirectory: flags['source-dir'],
        base: flags.base,
        ...(flags.lint ? { lint: { prepare, analyzer } } : {}),
        progress,
      })
    );
    await this.writeReport(renderFlowReport(result), flags['output-file']);
    if (shouldFail(result, flags['fail-on'])) {
      process.exitCode = 1;
    }
    return result;
  }

  private async writeReport(content: string, outputFile: string | undefined): Promise<void> {
    if (outputFile === undefined) {
      this.log(content);
      return;
    }
    this.log(
      messages.getMessage('info.wrote-output', [await writeFlowReportFile(outputFile, content, flowCheckFailed)])
    );
  }
}
