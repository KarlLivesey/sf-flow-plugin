/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import type { FlowBenchmarkResult, FlowBenchmarkRequest } from '../../types/flow-benchmark.js';
import type { FlowDebugLogLevel } from '../../types/flow-debug.js';
import type { BenchmarkFlagValues } from '../../utils/flow-benchmark-command.js';
import { executeFlowBenchmark } from '../../utils/flow-benchmark-execution.js';
import { createFlowCommandContext, validateNamedFlowFlags } from '../../utils/flow-command.js';
import { prepareFlowBenchmarkDestinations, type FlowBenchmarkDestinations } from '../../utils/flow-benchmark-files.js';
import { persistFlowBenchmark } from '../../utils/flow-benchmark-output-transaction.js';
import {
  parseBenchmarkWaitMinutes,
  parseBenchmarkPercentile,
  parseNonnegativeBenchmarkInteger,
  parsePositiveBenchmarkInteger,
} from '../../utils/flow-benchmark-flags.js';
import { withFlowProgress } from '../../utils/flow-progress.js';
import { qualifiedFlowName } from '../../utils/flow-state.js';
import { benchmarkReportFlags } from '../../utils/flow-benchmark-command-flags.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.benchmark');

export type { BenchmarkFlagValues } from '../../utils/flow-benchmark-command.js';

export default class FlowBenchmark extends SfCommand<FlowBenchmarkResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');

  public static override readonly flags = {
    ...benchmarkReportFlags,
    'api-name': Flags.string({
      char: 'n',
      required: true,
      summary: messages.getMessage('flags.api-name.summary'),
    }),
    'target-org': Flags.requiredOrg({
      char: 'o',
      required: false,
      summary: messages.getMessage('flags.target-org.summary'),
    }),
    input: Flags.string({
      default: [],
      multiple: true,
      exclusive: ['input-file'],
      summary: messages.getMessage('flags.input.summary'),
    }),
    'input-file': Flags.file({
      exists: true,
      exclusive: ['input'],
      summary: messages.getMessage('flags.input-file.summary'),
    }),
    iterations: Flags.custom<number>({
      default: 100,
      parse: (input: string): Promise<number> => Promise.resolve(parsePositiveBenchmarkInteger(input)),
      summary: messages.getMessage('flags.iterations.summary'),
    })(),
    warmup: Flags.custom<number>({
      default: 10,
      parse: (input: string): Promise<number> => Promise.resolve(parseNonnegativeBenchmarkInteger(input)),
      summary: messages.getMessage('flags.warmup.summary'),
    })(),
    concurrency: Flags.custom<number>({
      default: 1,
      parse: (input: string): Promise<number> => Promise.resolve(parsePositiveBenchmarkInteger(input)),
      summary: messages.getMessage('flags.concurrency.summary'),
    })(),
    wait: Flags.custom<number>({
      default: 2,
      parse: (input: string): Promise<number> => Promise.resolve(parseBenchmarkWaitMinutes(input)),
      summary: messages.getMessage('flags.wait.summary'),
    })(),
    percentile: Flags.custom<number>({
      default: [50, 90, 95, 99],
      multiple: true,
      parse: (input: string): Promise<number> => Promise.resolve(parseBenchmarkPercentile(input)),
      summary: messages.getMessage('flags.percentile.summary'),
    })(),
    'continue-on-error': Flags.boolean({
      default: false,
      summary: messages.getMessage('flags.continue-on-error.summary'),
    }),
    'include-failed': Flags.boolean({
      default: false,
      summary: messages.getMessage('flags.include-failed.summary'),
    }),
    'raw-log-dir': Flags.directory({
      exists: false,
      summary: messages.getMessage('flags.raw-log-dir.summary'),
    }),
    // No default: one would count as using the flag, and then --raw-log-dir would always be required.
    'exclude-warmup-logs': Flags.boolean({
      relationships: [{ type: 'some', flags: ['raw-log-dir'] }],
      summary: messages.getMessage('flags.exclude-warmup-logs.summary'),
    }),
    'output-file': Flags.file({
      summary: messages.getMessage('flags.output-file.summary'),
    }),
    'dry-run': Flags.boolean({
      default: false,
      summary: messages.getMessage('flags.dry-run.summary'),
    }),
    confirm: Flags.boolean({
      default: false,
      summary: messages.getMessage('flags.confirm.summary'),
    }),
    'log-level': Flags.custom<FlowDebugLogLevel>({
      default: 'detailed',
      options: ['detailed', 'finest'],
      summary: messages.getMessage('flags.log-level.summary'),
    })(),
    'if-active-version': Flags.custom<number>({
      parse: (input: string): Promise<number> => Promise.resolve(parsePositiveBenchmarkInteger(input)),
      summary: messages.getMessage('flags.if-active-version.summary'),
    })(),
    namespace: Flags.string({
      summary: messages.getMessage('flags.namespace.summary'),
    }),
    'api-version': Flags.orgApiVersion({
      summary: messages.getMessage('flags.api-version.summary'),
    }),
  };

  private interruptListeners: NodeJS.SignalsListener[] = [];

  public override async _run<R>(): Promise<R> {
    const existing = new Set(process.listeners('SIGINT'));
    // Salesforce's lifecycle hook is named _run; capture only the listener it installs synchronously.
    // eslint-disable-next-line no-underscore-dangle
    const pending = super._run<R>();
    this.interruptListeners = process.listeners('SIGINT').filter((listener) => !existing.has(listener));
    try {
      return await pending;
    } finally {
      this.interruptListeners.forEach((listener) => {
        process.removeListener('SIGINT', listener);
      });
    }
  }
  public async run(): Promise<FlowBenchmarkResult> {
    const flags = await this.parseFlags();
    validateNamedFlowFlags(flags);
    const context = createFlowCommandContext(flags);
    const destinations = await prepareFlowBenchmarkDestinations(
      flags['output-file'],
      flags['raw-log-dir'],
      flags['exclude-warmup-logs']
    );
    const result = await this.execute(flags, context, destinations);
    if (
      result.successful === false ||
      result.comparison?.exceeded === true ||
      (!result.dryRun && flags['max-regression'] !== undefined && result.comparison?.exceeded === null)
    ) {
      process.exitCode = 1;
    }
    return result;
  }

  public async parseFlags(): Promise<BenchmarkFlagValues> {
    const { flags } = await this.parse(FlowBenchmark);
    return flags;
  }

  private async execute(
    flags: BenchmarkFlagValues,
    context: ReturnType<typeof createFlowCommandContext>,
    destinations: FlowBenchmarkDestinations
  ): Promise<FlowBenchmarkResult> {
    const artifact = await withFlowProgress(this.spinner, 'benchmark', async (progress) =>
      executeFlowBenchmark(
        { flags, context, destinations, interruptListeners: this.interruptListeners },
        progress,
        (request) => {
          this.warnExecution(request);
        }
      )
    );
    if (artifact.result.comparison !== undefined && !this.jsonEnabled()) {
      this.log(JSON.stringify(artifact.result.comparison));
    }
    await persistFlowBenchmark(destinations, artifact);
    this.writeHumanOutput(artifact.result);
    return artifact.result;
  }

  private warnExecution(request: FlowBenchmarkRequest): void {
    if (this.jsonEnabled() || request.dryRun) {
      return;
    }
    this.warn(messages.getMessage('warnings.rollback', [request.iterations + request.warmup]));
    if (request.rawLogDirectory !== undefined) {
      this.warn(messages.getMessage('warnings.raw-log'));
    }
  }

  private writeHumanOutput(result: FlowBenchmarkResult): void {
    this.table({
      title: messages.getMessage('info.summary-title', [
        qualifiedFlowName(result.apiName, result.namespace),
        result.version,
      ]),
      data: [
        {
          iterations: `${result.completedSamples}/${result.iterations + result.warmup}`,
          concurrency: `${result.effectiveConcurrency} effective (${result.requestedConcurrency} requested)`,
          timeout: result.sampleTimeoutMilliseconds,
          failures: result.failedSamples,
          totalWallClock: result.totalWallClockMilliseconds,
          measuredWallClock: result.measuredWallClockMilliseconds,
          throughput: result.throughputPerSecond ?? '-',
          logLevel: result.logLevel,
        },
      ],
      columns: [
        { key: 'iterations', name: 'Completed samples' },
        { key: 'concurrency', name: 'Concurrency' },
        { key: 'timeout', name: 'Sample timeout (ms)' },
        { key: 'failures', name: 'Failures' },
        { key: 'totalWallClock', name: 'Total wall-clock (ms)' },
        { key: 'measuredWallClock', name: 'Measured wall-clock (ms)' },
        { key: 'throughput', name: 'Measured samples/s' },
        { key: 'logLevel', name: 'Log level' },
      ],
    });
    this.writeStatistics(result);
    this.writeSamples(result);
  }

  private writeSamples(result: FlowBenchmarkResult): void {
    this.table({
      title: messages.getMessage('info.samples-title'),
      data: result.samples.map((sample) => ({ ...sample })),
      columns: [
        { key: 'phase', name: 'Phase' },
        { key: 'sample', name: 'Sample' },
        { key: 'inputIndex', name: 'Input index' },
        { key: 'successful', name: 'Successful' },
        { key: 'rollbackConfirmed', name: 'Rollback' },
        { key: 'wallClockMilliseconds', name: 'Wall-clock (ms)' },
        { key: 'cpuTimeMilliseconds', name: 'CPU (ms)' },
        { key: 'errorCode', name: 'Error' },
        { key: 'errorMessage', name: 'Error detail' },
      ],
    });
  }

  private writeStatistics(result: FlowBenchmarkResult): void {
    const rows = [
      { metric: 'Wall-clock', statistics: result.wallClock },
      { metric: 'CPU', statistics: result.cpuTime },
    ].flatMap(({ metric, statistics }) =>
      statistics === null
        ? []
        : [
            {
              metric,
              count: statistics.count,
              minimum: statistics.minimum,
              maximum: statistics.maximum,
              mean: statistics.mean,
              percentiles: statistics.percentiles.map((entry) => `p${entry.percentile}=${entry.value}`).join(', '),
            },
          ]
    );
    this.table({
      title: messages.getMessage('info.statistics-title'),
      data: rows,
      columns: [
        { key: 'metric', name: 'Metric (ms)' },
        { key: 'count', name: 'Count' },
        { key: 'minimum', name: 'Min' },
        { key: 'maximum', name: 'Max' },
        { key: 'mean', name: 'Mean' },
        { key: 'percentiles', name: 'Percentiles' },
      ],
    });
  }
}
