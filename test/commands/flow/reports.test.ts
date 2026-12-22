/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect } from 'chai';

import FlowCompare from '../../../src/commands/flow/compare.js';
import FlowCoverage from '../../../src/commands/flow/coverage.js';
import FlowImpact, { parseImpactTarget } from '../../../src/commands/flow/impact.js';
import FlowRollback from '../../../src/commands/flow/rollback.js';
import FlowRunMode from '../../../src/commands/flow/run-mode.js';
import FlowTriggerOrder from '../../../src/commands/flow/trigger-order.js';
import { FlowCoverageService } from '../../../src/services/flow-coverage-service.js';
import { FlowRollbackService } from '../../../src/services/flow-rollback-service.js';
import { saveFlowSnapshot } from '../../../src/services/flow-snapshot-service.js';
import type { JsonObject } from '../../../src/types/flow-analysis.js';
import { renderFlowMetadataXmlForComparison } from '../../../src/utils/flow-metadata-xml.js';
import { createCommandOrg } from '../../helpers/command-org.js';
import { commandTestContext as $$, commandUx } from '../../helpers/command-test-context.js';
import { documentFixture } from '../../helpers/flow-document-fixtures.js';

let directory: string;

async function writeFlow(name: string, metadata: JsonObject = {}): Promise<string> {
  const file = join(directory, `${name}.flow-meta.xml`);
  await writeFile(file, renderFlowMetadataXmlForComparison(documentFixture(metadata).metadata));
  return file;
}

async function exitCodeOf(work: () => Promise<unknown>): Promise<typeof process.exitCode> {
  const previous = process.exitCode;
  process.exitCode = undefined;
  try {
    await work();
    return process.exitCode;
  } finally {
    process.exitCode = previous;
  }
}

beforeEach(async (): Promise<void> => {
  directory = await mkdtemp(join(tmpdir(), 'flow reports cli '));
});

afterEach(async (): Promise<void> => {
  await rm(directory, { recursive: true, force: true });
});

describe('flow run-mode and impact from local source', (): void => {
  it('lists system-context Flows by default and fails on request', async (): Promise<void> => {
    await writeFlow('Elevated', { runInMode: 'SystemModeWithoutSharing' });
    await writeFlow('Ordinary');
    const args = ['--source-dir', directory, '--json'];
    const result = await FlowRunMode.run(args);
    expect(result.flows.map((flow) => flow.flow)).to.deep.equal(['Elevated']);
    expect(await exitCodeOf(async () => FlowRunMode.run(args))).to.equal(undefined);
    expect(await exitCodeOf(async () => FlowRunMode.run([...args, '--fail-on-match']))).to.equal(1);
  });

  it('finds a field in formatted XML and its parent Flow', async (): Promise<void> => {
    await writeFlow('Child', {
      recordLookups: [{ name: 'Get', object: 'Account', filters: [{ field: 'Status__c', operator: 'EqualTo' }] }],
    });
    await writeFlow('Parent', { subflows: [{ name: 'Call', flowName: 'Child' }] });
    const args = ['--source-dir', directory, '--field', 'Account.Status__c', '--json'];
    const result = await FlowImpact.run(args);
    expect(result.flows.map(({ flow, relation }) => [flow, relation])).to.deep.equal([
      ['Child', 'direct'],
      ['Parent', 'parent'],
    ]);
    expect(await exitCodeOf(async () => FlowImpact.run([...args, '--fail-on-match']))).to.equal(1);
  });

  it('rejects components that are not fully named', (): void => {
    for (const flags of [{ field: 'Status__c' }, { field: 'A.B.C' }, { 'apex-class': 'Bad Name' }]) {
      expect(() => parseImpactTarget(flags))
        .to.throw()
        .with.property('name', 'FlowInputInvalid');
    }
  });
});

describe('flow trigger-order from local source', (): void => {
  const start = { object: 'Account', triggerType: 'RecordAfterSave', recordTriggerType: 'Create' };

  it('reads trigger order values from XML', async (): Promise<void> => {
    await writeFlow('Second', { start, triggerOrder: 20 });
    await writeFlow('First', { start, triggerOrder: 5 });
    const args = ['--source-dir', directory, '--object', 'Account', '--fail-on-unordered'];
    const decided = await FlowTriggerOrder.run(args);
    expect(decided.groups[0]?.flows.map(({ flow, position }) => [flow, position])).to.deep.equal([
      ['First', 1],
      ['Second', 2],
    ]);
    expect(await exitCodeOf(async () => FlowTriggerOrder.run(args))).to.equal(undefined);
  });

  it('warns about an undecided order and fails on request', async (): Promise<void> => {
    const args = ['--source-dir', directory];
    await writeFlow('Blank_A', { start });
    await writeFlow('Blank_B', { start });
    expect(await exitCodeOf(async () => FlowTriggerOrder.run(args))).to.equal(undefined);
    expect(await exitCodeOf(async () => FlowTriggerOrder.run([...args, '--fail-on-unordered']))).to.equal(1);
    expect(commandUx.warn.calledWithMatch('no trigger order')).to.equal(true);
  });
});

describe('flow compare run mode and End elements', (): void => {
  it('hides a re-save but still shows a run-mode change in the summary', async (): Promise<void> => {
    const before = await writeFlow('managed__Root_Flow', { assignments: [{ name: 'Set' }] });
    const folder = await mkdtemp(join(directory, 'after '));
    const after = join(folder, 'managed__Root_Flow.flow-meta.xml');
    const resaved = documentFixture({
      assignments: [{ name: 'Set', connector: { targetReference: 'END_1' } }],
      ends: [{ name: 'END_1' }],
      runInMode: 'UserMode',
    });
    await writeFile(after, renderFlowMetadataXmlForComparison(resaved.metadata));
    const result = await FlowCompare.run(['--from-file', before, '--to-file', after, '--ignore-end-elements']);
    expect(result.changes.map((change) => change.path)).to.deep.equal(['$.runInMode']);
    expect(result.ignoreEndElements).to.equal(true);
    expect(commandUx.log.args.flat().join('\n')).to.contain(
      'Run mode: DefaultMode (launch-dependent) → UserMode (user)'
    );
  });
});

describe('flow coverage exit status', (): void => {
  it('fails when a Flow is below the minimum and explains missing coverage', async (): Promise<void> => {
    $$.SANDBOX.stub(FlowCoverage.prototype, 'parseFlags').resolves({
      'api-name': undefined,
      namespace: undefined,
      'target-org': createCommandOrg(),
      'api-version': undefined,
      'min-coverage': 80,
    });
    const measure = $$.SANDBOX.stub(FlowCoverageService.prototype, 'measure').resolves({
      targetOrg: 'admin@example.com',
      minimumCoverage: 80,
      flowsMeasured: 1,
      flowsWithoutTests: 1,
      flowsBelowMinimum: 1,
      screenFlowsSkipped: [],
      flows: [],
    });
    expect(await exitCodeOf(async () => FlowCoverage.run([]))).to.equal(1);
    expect(measure.firstCall.args[0]).to.include({ minimumCoverage: 80, targetOrg: 'admin@example.com' });
    expect(commandUx.warn.calledWithMatch('sf apex run test --code-coverage')).to.equal(true);
  });
});

describe('flow rollback command', (): void => {
  it('reads the snapshot and passes the selection to the service', async (): Promise<void> => {
    await saveFlowSnapshot(
      [documentFixture()],
      { apiNames: [], version: 'active', targetOrg: 'admin@example.com' },
      directory
    );
    $$.SANDBOX.stub(FlowRollback.prototype, 'parseFlags').resolves({
      snapshot: join(directory, 'snapshot.json'),
      'api-name': ['Root_Flow'],
      all: undefined,
      'target-org': createCommandOrg(),
      'if-active-version': 2,
      'api-version': undefined,
      'dry-run': true,
    });
    const rollback = $$.SANDBOX.stub(FlowRollbackService.prototype, 'rollback').resolves({
      targetOrg: 'admin@example.com',
      snapshotCreatedAt: '2026-12-01T00:00:00.000Z',
      dryRun: true,
      changed: false,
      flows: [{ flow: 'managed__Root_Flow', previousActiveVersion: 2, activeVersion: 1, changed: false }],
      skipped: [],
    });
    await FlowRollback.run([]);
    expect(rollback.firstCall.args[0].manifest.flows).to.have.length(1);
    expect(rollback.firstCall.args[1]).to.deep.equal({
      apiNames: ['Root_Flow'],
      targetOrg: 'admin@example.com',
      dryRun: true,
      expectedActiveVersion: 2,
    });
  });

  it('requires an explicit choice between named Flows and every Flow', async (): Promise<void> => {
    try {
      await FlowRollback.run(['--snapshot', await writeFlow('Any')]);
      expect.fail('Expected a flag error.');
    } catch (error: unknown) {
      expect(error).to.have.property('message').that.contains('--all');
    }
  });
});
