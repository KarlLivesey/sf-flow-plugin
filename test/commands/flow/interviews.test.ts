/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import FlowDeleteInterviews from '../../../src/commands/flow/delete-interviews.js';
import FlowInterviews from '../../../src/commands/flow/interviews.js';
import { FlowDeleteInterviewsService } from '../../../src/services/flow-delete-interviews-service.js';
import { FlowInterviewsService } from '../../../src/services/flow-interviews-service.js';
import type { FlowDeleteInterviewsResult, FlowInterviewEntry } from '../../../src/types/flow-interview.js';
import { summariseInterviews } from '../../../src/utils/flow-interview-matching.js';
import { createCommandOrg } from '../../helpers/command-org.js';
import { commandTestContext as $$, commandUx } from '../../helpers/command-test-context.js';

const entry: FlowInterviewEntry = {
  id: '0Fo000000000001AAA',
  flow: 'Order',
  versionNumber: 1,
  versionStatus: 'Obsolete',
  active: false,
  status: 'Paused',
  label: 'Order 1',
  currentElement: 'Wait_For_Reply',
  pauseReason: null,
  owner: null,
  createdDate: '2026-01-01T00:00:00.000+0000',
  lastModifiedDate: '2026-01-01T00:00:00.000+0000',
};
const deletion: FlowDeleteInterviewsResult = {
  targetOrg: 'admin@example.com',
  plannedDeletions: [entry],
  deleted: [],
  alreadyGone: [],
  failures: [],
  skippedActive: 2,
  skippedRunning: 1,
  changed: false,
  dryRun: true,
};
const deleteFlags = {
  'target-org': createCommandOrg(),
  'api-name': 'Order',
  'interview-id': undefined,
  namespace: undefined,
  'flow-version': undefined,
  status: undefined,
  'older-than': undefined,
  'dry-run': true,
  'api-version': undefined,
};

describe('flow interviews command', (): void => {
  it('lists versions, and each interview with --details', async (): Promise<void> => {
    $$.SANDBOX.stub(FlowInterviews.prototype, 'parseFlags').resolves({
      'target-org': createCommandOrg(),
      'api-name': ['Order'],
      namespace: undefined,
      'flow-version': [1],
      status: ['Paused'],
      'older-than': { days: 30 },
      details: true,
      'api-version': undefined,
    });
    const list = $$.SANDBOX.stub(FlowInterviewsService.prototype, 'list').resolves({
      targetOrg: 'admin@example.com',
      total: 1,
      versions: summariseInterviews([entry]),
      interviews: [entry],
    });
    await FlowInterviews.run([]);
    expect(list.firstCall.args[0]).to.deep.include({
      apiNames: ['Order'],
      flowVersions: [1],
      statuses: ['Paused'],
      olderThanDays: 30,
    });
    expect(commandUx.table.callCount).to.equal(2);
  });
});

describe('flow delete-interviews command', (): void => {
  it('defaults to a dry run and says what it left alone', async (): Promise<void> => {
    expect(FlowDeleteInterviews.flags['dry-run'].default).to.equal(true);
    $$.SANDBOX.stub(FlowDeleteInterviews.prototype, 'parseFlags').resolves(deleteFlags);
    const remove = $$.SANDBOX.stub(FlowDeleteInterviewsService.prototype, 'deleteInterviews').resolves(deletion);
    await FlowDeleteInterviews.run([]);
    expect(remove.firstCall.args[0]).to.deep.include({ apiNames: ['Order'], interviewIds: [], dryRun: true });
    expect(commandUx.warn.callCount).to.equal(2);
    expect(process.exitCode).to.equal(undefined);
  });

  it('exits with status 1 when Salesforce refuses an interview', async (): Promise<void> => {
    $$.SANDBOX.stub(FlowDeleteInterviews.prototype, 'parseFlags').resolves({ ...deleteFlags, 'dry-run': false });
    $$.SANDBOX.stub(FlowDeleteInterviewsService.prototype, 'deleteInterviews').resolves({
      ...deletion,
      failures: [{ id: entry.id, error: 'no access' }],
      dryRun: false,
    });
    try {
      await FlowDeleteInterviews.run([]);
      expect(process.exitCode).to.equal(1);
    } finally {
      process.exitCode = undefined;
    }
  });
});
