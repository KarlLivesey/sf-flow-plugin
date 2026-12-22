/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import type { FlowReportEntry, FlowReportResult } from '../../src/types/flow-report.js';
import { renderFlowReport } from '../../src/utils/flow-report-renderer.js';

function result(flow: Partial<FlowReportEntry>, overrides: Partial<FlowReportResult> = {}): FlowReportResult {
  return {
    base: 'origin/main',
    baseCommit: '0123456789',
    linted: false,
    flows: [
      {
        flow: 'Order_Flow',
        kind: 'changed',
        file: 'flows/Order_Flow.flow-meta.xml',
        status: 'Draft',
        changes: [],
        interfaceChanged: false,
        runMode: { runInMode: 'DefaultMode', context: 'launch-dependent' },
        parents: [],
        ...flow,
      },
    ],
    triggerOrder: [],
    findings: [],
    errors: 0,
    warnings: 0,
    ...overrides,
  };
}

describe('Flow report Markdown', (): void => {
  it('groups property changes by the element or setting they belong to', (): void => {
    const markdown = renderFlowReport(
      result({
        changes: [
          { kind: 'changed', path: '$.decisions[name="Check"].label', before: 'A', after: 'B' },
          { kind: 'added', path: '$.decisions[name="Check"].rules[name="Yes"]', after: {} },
          { kind: 'added', path: '$.recordLookups[name="Get"]', after: {} },
          { kind: 'changed', path: '$.start.object', before: 'A', after: 'B' },
          { kind: 'removed', path: '$.description', before: 'Old' },
        ],
      })
    );
    expect(markdown.split('\n').filter((line) => line.startsWith('- '))).to.deep.equal([
      '- changed: `Check` in `decisions`',
      '- added: `Get` in `recordLookups`',
      '- changed: `start`',
      '- removed: `description`',
    ]);
    expect(markdown).to.contain('Lint was not run.');
  });

  it('stays within the size GitHub accepts and says what it left out', (): void => {
    const changes = Array.from({ length: 500 }, (_, index) => ({
      kind: 'added' as const,
      path: `$.assignments[name="Set_${index}"]`,
      after: {},
    }));
    const finding = { flow: 'Order_Flow', check: 'lint' as const, code: 'rule', severity: 'warning' as const };
    const findings = changes.map(() => ({ ...finding, message: 'Message', element: null, line: null }));
    const markdown = renderFlowReport(result({ changes }, { findings, warnings: 500 }));
    expect(markdown).to.contain('- 480 more not shown.');
    expect(markdown).to.contain('450 more not shown.');
    expect(markdown.length).to.be.lessThan(65_536);
  });
});
