/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { flowInputInvalid } from '../../errors/flow-errors.js';
import { inspectFlowImpact } from '../../services/flow-impact-service.js';
import type { FlowImpactResult, FlowImpactTarget } from '../../types/flow-impact.js';
import {
  activeVersionFlag,
  commandDocuments,
  documentFlags,
  validateDocumentFlags,
} from '../../utils/flow-document-command.js';
import { withFlowProgress } from '../../utils/flow-progress.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-plugin', 'flow.impact');

const FIELD_PATTERN = /^([A-Za-z]\w*)\.([A-Za-z]\w*)$/u;
const CLASS_PATTERN = /^[A-Za-z]\w*(?:\.[A-Za-z]\w*)?$/u;

export function parseImpactTarget(flags: {
  field?: string | undefined;
  'apex-class'?: string | undefined;
}): FlowImpactTarget {
  if (flags.field !== undefined) {
    const [, object, field] = FIELD_PATTERN.exec(flags.field) ?? [];
    if (object === undefined || field === undefined) {
      throw flowInputInvalid(`Field "${flags.field}" must be written as Object.Field, for example Account.Status__c.`);
    }
    return { kind: 'field', object, field };
  }
  const className = flags['apex-class'] ?? '';
  if (!CLASS_PATTERN.test(className)) {
    throw flowInputInvalid(`"${className}" is not a valid Apex class name.`);
  }
  return { kind: 'apex', className };
}

export default class FlowImpact extends SfCommand<FlowImpactResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');
  public static override readonly flags = {
    field: Flags.string({
      exactlyOne: ['field', 'apex-class'],
      summary: messages.getMessage('flags.field.summary'),
    }),
    'apex-class': Flags.string({
      exactlyOne: ['field', 'apex-class'],
      summary: messages.getMessage('flags.apex-class.summary'),
    }),
    'source-dir': Flags.directory({ exists: true, summary: messages.getMessage('flags.source-dir.summary') }),
    'target-org': documentFlags['target-org'],
    'api-version': documentFlags['api-version'],
    'flow-version': activeVersionFlag,
    'fail-on-match': Flags.boolean({ default: false, summary: messages.getMessage('flags.fail-on-match.summary') }),
  };

  public async run(): Promise<FlowImpactResult> {
    const { flags } = await this.parse(FlowImpact);
    validateDocumentFlags(this.argv);
    const target = parseImpactTarget(flags);
    const result = await withFlowProgress(this.spinner, 'impact', async (progress) =>
      inspectFlowImpact(await commandDocuments(flags, progress, { skipInactive: true }), target)
    );
    this.writeTable(result);
    if (flags['fail-on-match'] && result.flows.length > 0) {
      process.exitCode = 1;
    }
    return result;
  }

  private writeTable(result: FlowImpactResult): void {
    this.table({
      title: messages.getMessage('info.title', [result.component, result.direct, result.parents, result.flowsScanned]),
      data: result.flows.map((flow) => ({
        flow: flow.flow,
        version: flow.version ?? '-',
        relation: flow.relation,
        certainty: flow.certainty,
        where:
          flow.relation === 'parent'
            ? flow.path.join(' → ')
            : [...new Set(flow.references.map((reference) => reference.element ?? reference.path))].join(', '),
      })),
      columns: [
        { key: 'flow', name: 'Flow' },
        { key: 'version', name: 'Version' },
        { key: 'relation', name: 'Relation' },
        { key: 'certainty', name: 'Certainty' },
        { key: 'where', name: 'Where' },
      ],
    });
  }
}
