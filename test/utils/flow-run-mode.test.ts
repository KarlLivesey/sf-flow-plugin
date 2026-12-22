/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { inspectFlowRunModes } from '../../src/services/flow-run-mode-service.js';
import type { FlowCompareRequest, JsonObject } from '../../src/types/flow-analysis.js';
import type { FlowRunContext } from '../../src/types/flow-run-mode.js';
import { compareRequestedMetadata } from '../../src/utils/flow-requested-comparison.js';
import { FLOW_RUN_CONTEXTS, flowRunMode } from '../../src/utils/flow-run-mode.js';
import { documentFixture } from '../helpers/flow-document-fixtures.js';

const request: FlowCompareRequest = {
  apiName: 'Root_Flow',
  targetOrg: 'admin@example.com',
  from: 'active',
  to: 'latest',
  fromOrg: 'admin@example.com',
  toOrg: 'admin@example.com',
  scopes: [],
  ignoreOrder: false,
  ignorePaths: [],
};

describe('Flow run mode', (): void => {
  const cases: Array<[string, JsonObject, FlowRunContext]> = [
    ['no mode', {}, 'launch-dependent'],
    ['a null Tooling API mode', { runInMode: null }, 'launch-dependent'],
    ['the default mode', { runInMode: 'DefaultMode' }, 'launch-dependent'],
    ['a record trigger', { start: { triggerType: 'RecordAfterSave' } }, 'system-without-sharing'],
    ['a schedule', { start: { triggerType: 'Scheduled' } }, 'system-without-sharing'],
    ['a trigger that is None', { start: { triggerType: 'None' } }, 'launch-dependent'],
    ['a trigger with its own mode', { runInMode: 'UserMode', start: { triggerType: 'Scheduled' } }, 'user'],
    ['system mode with sharing', { runInMode: 'SystemModeWithSharing' }, 'system-with-sharing'],
    ['system mode without sharing', { runInMode: 'SystemModeWithoutSharing' }, 'system-without-sharing'],
    ['a mode added later', { runInMode: 'FutureMode' }, 'unknown'],
  ];
  for (const [label, metadata, context] of cases) {
    it(`reports ${context} for ${label}`, (): void => {
      expect(flowRunMode(metadata).context).to.equal(context);
    });
  }

  it('can list only Flows where a mode was chosen', (): void => {
    const documents = [
      documentFixture({ start: { triggerType: 'Scheduled' } }, null),
      documentFixture({ runInMode: 'SystemModeWithoutSharing' }),
    ];
    const contexts: FlowRunContext[] = ['system-without-sharing'];
    expect(inspectFlowRunModes(documents, { contexts, explicitOnly: false }).flows).to.have.length(2);
    const explicit = inspectFlowRunModes(documents, { contexts, explicitOnly: true });
    expect(explicit.flows.map((flow) => flow.flow)).to.deep.equal(['managed__Root_Flow']);
    expect(explicit.flowsScanned).to.equal(2);
  });

  it('offers every context as a filter', (): void => {
    expect(new Set(cases.map(([, , context]) => context))).to.deep.equal(new Set(FLOW_RUN_CONTEXTS));
  });
});

describe('Run-mode changes in a comparison', (): void => {
  const elevated = { from: {}, to: { runInMode: 'SystemModeWithoutSharing' } };

  it('flags the change even when --only leaves metadata out', (): void => {
    const comparison = compareRequestedMetadata({ ...request, scopes: ['elements'] }, elevated, false);
    expect(comparison.changes).to.deep.equal([]);
    expect(comparison.runModeChange).to.deep.equal({
      from: { runInMode: 'DefaultMode', context: 'launch-dependent' },
      to: { runInMode: 'SystemModeWithoutSharing', context: 'system-without-sharing' },
    });
  });

  it('flags a new trigger that moves the Flow into system context', (): void => {
    const comparison = compareRequestedMetadata(
      request,
      { from: {}, to: { start: { triggerType: 'RecordAfterSave' } } },
      false
    );
    expect(comparison.runModeChange?.to.context).to.equal('system-without-sharing');
  });

  it('stays silent for equivalent modes and explicitly ignored paths', (): void => {
    const same = { from: {}, to: { runInMode: 'DefaultMode' } };
    expect(compareRequestedMetadata(request, same, false)).to.not.have.property('runModeChange');
    const ignored = { ...request, ignorePaths: ['$.runInMode'] };
    expect(compareRequestedMetadata(ignored, elevated, false)).to.not.have.property('runModeChange');
  });
});
