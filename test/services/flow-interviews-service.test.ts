/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { FlowDeleteInterviewsService } from '../../src/services/flow-delete-interviews-service.js';
import { FlowInterviewsService } from '../../src/services/flow-interviews-service.js';
import type { FlowDeleteInterviewsRequest, FlowInterviewsRequest } from '../../src/types/flow-interview.js';
import { expectErrorName, FakeFlowGateway, flowDefinition, flowVersion } from '../helpers/fake-flow-gateway.js';
import { FakeInterviewGateway, interview } from '../helpers/fake-interview-gateway.js';

const ORDER = '300000000000001';
const REFUND = '300000000000002';
const retired = { ...flowVersion(ORDER, 1, 'Obsolete'), id: '301000000000011AAA' };
const active = { ...flowVersion(ORDER, 2, 'Active'), id: '301000000000012AAA' };
const refund = { ...flowVersion(REFUND, 1, 'Active'), id: '301000000000021AAA' };
const now = (): Date => new Date('2026-06-01T00:00:00.000Z');

function flows(): FakeFlowGateway {
  return new FakeFlowGateway(
    [
      flowDefinition({ id: ORDER, apiName: 'Order', activeVersionId: active.id, latestVersionId: active.id }),
      flowDefinition({ id: REFUND, apiName: 'Refund', activeVersionId: refund.id, latestVersionId: refund.id }),
    ],
    [retired, active, refund]
  );
}

function interviews(): FakeInterviewGateway {
  return new FakeInterviewGateway([
    interview(1, retired.id),
    interview(2, retired.id, { status: 'Error', lastModifiedDate: '2025-06-01T00:00:00.000+0000' }),
    interview(3, retired.id, { status: 'Running' }),
    interview(4, active.id, { lastModifiedDate: '2026-05-31T00:00:00.000+0000' }),
    interview(5, refund.id, { status: 'VersionPaused' }),
    interview(6, null),
  ]);
}

const selection: FlowInterviewsRequest = {
  targetOrg: 'admin@example.com',
  apiNames: [],
  flowVersions: [],
  statuses: [],
};

async function list(overrides: Partial<FlowInterviewsRequest> = {}): Promise<number[]> {
  const service = new FlowInterviewsService({ flows: flows(), interviews: interviews() }, now);
  const result = await service.list({ ...selection, ...overrides });
  return result.interviews.map(({ id }) => Number(id.slice(3, 15)));
}

async function remove(
  overrides: Partial<FlowDeleteInterviewsRequest>,
  gateway = interviews()
): ReturnType<FlowDeleteInterviewsService['deleteInterviews']> {
  const service = new FlowDeleteInterviewsService({ flows: flows(), interviews: gateway }, now);
  return service.deleteInterviews({ ...selection, interviewIds: [], dryRun: false, ...overrides });
}

function idOf(number: number): string {
  return interview(number, null).id;
}

describe('FlowInterviewsService', (): void => {
  it('counts interviews for each Flow version across the org', async (): Promise<void> => {
    const service = new FlowInterviewsService({ flows: flows(), interviews: interviews() }, now);
    const { total, versions } = await service.list(selection);
    expect(total).to.equal(6);
    expect(
      versions.map((version) => [version.flow, version.versionNumber, version.active, version.paused, version.failed])
    ).to.deep.equal([
      [null, null, false, 1, 0],
      ['Order', 1, false, 1, 1],
      ['Order', 2, true, 1, 0],
      ['Refund', 1, true, 1, 0],
    ]);
    expect(versions[1]).to.include({ interviews: 3, oldestDate: '2025-06-01T00:00:00.000+0000' });
  });

  it('filters by Flow, version, status and age, longest wait first', async (): Promise<void> => {
    expect(await list({ apiNames: ['Order'] })).to.deep.equal([2, 1, 3, 4]);
    expect(await list({ apiNames: ['Order'], flowVersions: [2] })).to.deep.equal([4]);
    expect(await list({ statuses: ['Error', 'Running'] })).to.deep.equal([2, 3]);
    expect(await list({ olderThanDays: 200 })).to.deep.equal([2]);
  });

  it('leaves out other namespaces and interviews on unknown versions', async (): Promise<void> => {
    expect(await list({ namespace: 'example' })).to.deep.equal([]);
  });

  it('rejects selections that cannot match what was asked for', async (): Promise<void> => {
    await expectErrorName(list({ apiNames: ['Order'], flowVersions: [9] }), 'FlowVersionNotFound');
    await expectErrorName(list({ flowVersions: [1] }), 'FlowInterviewsFailed');
    await expectErrorName(list({ olderThanDays: 0 }), 'FlowInterviewsFailed');
    await expectErrorName(list({ apiNames: ['Missing'] }), 'FlowDefinitionNotFound');
  });
});

describe('FlowDeleteInterviewsService selection', (): void => {
  it('leaves the active version and running interviews alone by default', async (): Promise<void> => {
    const gateway = interviews();
    const result = await remove({ apiNames: ['Order'] }, gateway);
    expect(gateway.deletes).to.deep.equal([idOf(2), idOf(1)]);
    expect(result.deleted).to.deep.equal([idOf(2), idOf(1)]);
    expect(result).to.include({ skippedActive: 1, skippedRunning: 1, changed: true, dryRun: false });
  });

  it('includes the active version or running interviews when they are named', async (): Promise<void> => {
    expect((await remove({ apiNames: ['Order'], flowVersions: [2] })).deleted).to.deep.equal([idOf(4)]);
    expect((await remove({ apiNames: ['Order'], statuses: ['Running'] })).deleted).to.deep.equal([idOf(3)]);
  });

  it('deletes exactly the interviews named by ID, in either ID form', async (): Promise<void> => {
    const gateway = interviews();
    const result = await remove({ interviewIds: [idOf(4).slice(0, 15), idOf(6)] }, gateway);
    expect(gateway.deletes).to.deep.equal([idOf(4), idOf(6)]);
    expect(result.plannedDeletions.map(({ flow }) => flow)).to.deep.equal(['Order', null]);
  });

  it('deletes nothing when an ID is unknown or the selection is unclear', async (): Promise<void> => {
    const gateway = interviews();
    await expectErrorName(remove({ interviewIds: [idOf(1), idOf(99)] }, gateway), 'FlowDeleteInterviewsFailed');
    await expectErrorName(remove({}, gateway), 'FlowDeleteInterviewsFailed');
    await expectErrorName(
      remove({ apiNames: ['Order'], interviewIds: [idOf(1)] }, gateway),
      'FlowDeleteInterviewsFailed'
    );
    expect(gateway.deletes).to.deep.equal([]);
  });
});

describe('FlowDeleteInterviewsService outcomes', (): void => {
  it('checks permission but deletes nothing in a dry run', async (): Promise<void> => {
    const gateway = interviews();
    const result = await remove({ apiNames: ['Order'], dryRun: true }, gateway);
    expect(result.plannedDeletions).to.have.length(2);
    expect(result).to.include({ changed: false, dryRun: true });
    expect([gateway.permissionChecks, gateway.deletes]).to.deep.equal([1, []]);
  });

  it('stops before deleting without permission', async (): Promise<void> => {
    const gateway = interviews();
    gateway.deletable = false;
    await expectErrorName(remove({ apiNames: ['Order'] }, gateway), 'FlowMutationPermissionDenied');
    expect(gateway.deletes).to.deep.equal([]);
  });

  it('separates refusals from interviews that had already gone', async (): Promise<void> => {
    const gateway = interviews();
    gateway.refusals.set(idOf(1), 'insufficient access');
    gateway.removeEarly(idOf(2));
    const result = await remove({ apiNames: ['Order'] }, gateway);
    expect(result.failures).to.deep.equal([{ id: idOf(1), error: 'insufficient access' }]);
    expect(result.alreadyGone).to.deep.equal([idOf(2)]);
    expect(result).to.deep.include({ deleted: [], changed: false });
  });
});
