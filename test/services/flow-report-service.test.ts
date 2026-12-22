/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { basename } from 'node:path';

import { expect } from 'chai';

import { reportFlowChanges, type FlowReportRequest } from '../../src/services/flow-report-service.js';
import type { FlowReportResult } from '../../src/types/flow-report.js';
import { renderFlowReport } from '../../src/utils/flow-report-renderer.js';
import { expectErrorName } from '../helpers/fake-flow-gateway.js';
import { FlowGitFixture } from '../helpers/flow-git-fixture.js';

const callsChild = '<subflows><name>Call</name><flowName>Child</flowName></subflows>';
const input =
  '<variables><name>recordId</name><dataType>String</dataType><isCollection>false</isCollection><isInput>true</isInput><isOutput>false</isOutput></variables>';
const updateTrigger = (order = ''): string =>
  `<start><object>Account</object><recordTriggerType>Update</recordTriggerType><triggerType>RecordAfterSave</triggerType></start>${order}`;

let fixture: FlowGitFixture;

async function report(overrides: Partial<FlowReportRequest> = {}): Promise<FlowReportResult> {
  return reportFlowChanges({
    sourceDirectory: fixture.directory,
    base: 'main',
    progress: (): void => undefined,
    ...overrides,
  });
}

async function advanceMain(): Promise<void> {
  await fixture.git('checkout', '-q', 'main');
  await fixture.write('Unrelated');
  await fixture.write('Parent', `${callsChild}<description>Later</description>`);
  await fixture.commit();
  await fixture.git('checkout', '-q', 'feature');
}

/** Record the current files as the point the branch starts from. */
async function commitAsBase(): Promise<void> {
  await fixture.commit();
  await fixture.git('branch', '-f', 'main');
}

beforeEach(async (): Promise<void> => {
  fixture = await FlowGitFixture.create();
  await fixture.write('Child');
  await fixture.write('Parent', callsChild);
  await fixture.write('Existing_Trigger', updateTrigger());
  await fixture.commit();
  await fixture.git('checkout', '-qb', 'feature');
});

afterEach(async (): Promise<void> => fixture.dispose());

describe('Flow change report', (): void => {
  it('reports only what the branch changed, not later work on the base branch', async (): Promise<void> => {
    const start = await fixture.git('rev-parse', 'HEAD');
    await fixture.write('Child', input);
    await fixture.commit();
    await advanceMain();
    const result = await report();
    expect(result.baseCommit).to.equal(start);
    expect(result.flows.map(({ flow, kind }) => [flow, kind])).to.deep.equal([['Child', 'changed']]);
    expect(result.flows[0]).to.deep.include({ interfaceChanged: true, parents: ['Parent'] });
    expect(renderFlowReport(result)).to.contain('has different inputs or outputs. Check the Flows that depend on it');
  });

  it('reports a removed Flow and the parent it breaks', async (): Promise<void> => {
    await fixture.remove('Child');
    const result = await report();
    expect(result.flows[0]).to.include({ flow: 'Child', kind: 'removed', status: null });
    expect(result.findings.map(({ flow, code }) => [flow, code])).to.deep.equal([['Parent', 'missing-subflow']]);
    expect(result.errors).to.equal(1);
    expect(renderFlowReport(result)).to.contain('was removed, but these Flows depend on it: `Parent`');
  });

  it('treats a move between folders, layout edits and End elements as no real change', async (): Promise<void> => {
    await fixture.write('Child', '<assignments><name>Set</name><locationX>1</locationX></assignments>');
    await commitAsBase();
    await fixture.remove('Child');
    await fixture.write(
      'moved/Child',
      '<assignments><name>Set</name><locationX>9</locationX><connector><targetReference>END_1</targetReference></connector></assignments><ends><name>END_1</name></ends>'
    );
    await fixture.git('add', '-A');
    const result = await report();
    expect(result.flows).to.have.length(1);
    expect(result.flows[0]).to.deep.include({ kind: 'changed', file: 'moved/Child.flow-meta.xml', changes: [] });
    expect(renderFlowReport(result)).to.contain('Only the layout, End elements or file location changed.');
  });
});

describe('Flow change report without changes', (): void => {
  it('says so when nothing changed, without starting the analyser', async (): Promise<void> => {
    const unexpected = async (): Promise<never> => Promise.reject(new Error('Nothing should be linted.'));
    const result = await report({ lint: { prepare: unexpected, analyzer: { analyse: unexpected } } });
    expect(result.flows).to.deep.equal([]);
    expect(renderFlowReport(result)).to.contain('No Flows changed.');
  });
});

describe('Flow change report context and order', (): void => {
  it('flags run-mode changes and undecided trigger order', async (): Promise<void> => {
    await fixture.write('Child', '<runInMode>SystemModeWithoutSharing</runInMode>');
    await fixture.write('New_Trigger', updateTrigger());
    await fixture.git('add', '-A');
    const result = await report();
    expect(result.triggerOrder.map(({ object, ordered }) => [object, ordered])).to.deep.equal([['Account', false]]);
    const markdown = renderFlowReport(result);
    expect(markdown).to.contain('now runs as: system, without sharing. Before: depends on what launches it.');
    expect(markdown).to.contain('`New_Trigger`** is new and runs as: system, without sharing');
    expect(markdown).to.contain('which runs first is unclear: `Existing_Trigger`, `New_Trigger`');
  });

  it('leaves trigger order out when an edit does not touch it', async (): Promise<void> => {
    await fixture.write('Other_Trigger', updateTrigger());
    await commitAsBase();
    await fixture.write('Other_Trigger', `${updateTrigger()}<description>New text</description>`);
    expect((await report()).triggerOrder).to.deep.equal([]);
    await fixture.write('Other_Trigger', updateTrigger('<triggerOrder>5</triggerOrder>'));
    expect((await report()).triggerOrder).to.have.length(1);
  });
});

function recordingLint(): { lint: NonNullable<FlowReportRequest['lint']>; targets: string[] } {
  const targets: string[] = [];
  const analyse: NonNullable<FlowReportRequest['lint']>['analyzer']['analyse'] = async (request) => {
    targets.push(...(request.targets ?? []));
    return [
      {
        rule: 'example-rule',
        severity: 'warning',
        message: 'Avoid | this\n<b>@team</b>',
        element: null,
        path: null,
        evidence: [],
        locations: [{ file: targets[0] ?? '', startLine: 7, primary: true }],
      } as never,
    ];
  };
  return { targets, lint: { prepare: async (): Promise<void> => undefined, analyzer: { analyse } } };
}

describe('Flow change report linting', (): void => {
  it('lints only changed Flows and keeps local paths out of the report', async (): Promise<void> => {
    await fixture.write('Child', input);
    const { lint, targets } = recordingLint();
    const result = await report({ lint });
    expect(targets.map((file) => basename(file))).to.deep.equal(['Child.flow-meta.xml']);
    expect(result).to.include({ linted: true, warnings: 1, errors: 0 });
    expect(result.findings[0]).to.include({ flow: 'Child', line: 7 });
    expect(JSON.stringify(result)).not.to.contain(fixture.directory);
    const markdown = renderFlowReport(result);
    expect(markdown).to.contain('Avoid \\| this \\<b\\>@\u200Bteam');
    expect(markdown).not.to.contain(fixture.directory);
  });

  it('rejects an unknown base and unrelated histories', async (): Promise<void> => {
    await expectErrorName(report({ base: '--all' }), 'FlowSourceInvalid');
    await fixture.git('checkout', '-q', '--orphan', 'unrelated');
    await fixture.commit('unrelated history');
    await expectErrorName(report(), 'FlowSourceInvalid');
  });
});
