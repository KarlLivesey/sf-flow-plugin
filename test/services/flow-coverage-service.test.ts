/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { FlowCoverageService } from '../../src/services/flow-coverage-service.js';
import type { FlowCoverageGateway, FlowCoverageRecord } from '../../src/types/flow-coverage.js';
import type { FlowVersion } from '../../src/types/flow.js';
import { FakeFlowGateway, flowDefinition, flowVersion } from '../helpers/fake-flow-gateway.js';

const ORDER = '300000000000001';
const SCREEN = '300000000000002';
const INACTIVE = '300000000000003';

const metadata = {
  start: { connector: { targetReference: 'Check_Status' } },
  decisions: [
    {
      name: 'Check_Status',
      rules: [{ name: 'Approved', label: 'Approved', connector: { targetReference: 'Send_Email' } }],
      defaultConnector: { targetReference: 'Log_Rejection' },
    },
  ],
  assignments: [{ name: 'Log_Rejection', connector: { targetReference: 'Notify' } }, { name: 'Notify' }],
  actionCalls: [{ name: 'Send_Email', actionType: 'emailSimple', connector: { targetReference: 'END_1' } }],
  ends: [{ name: 'END_1' }],
};

function version(definitionId: string, processType: string): FlowVersion {
  return { ...flowVersion(definitionId, 1, 'Active'), processType };
}

const versions = [version(ORDER, 'AutoLaunchedFlow'), version(SCREEN, 'Flow'), version(INACTIVE, 'AutoLaunchedFlow')];
const orderVersion = flowVersion(ORDER, 1, 'Active').id;

function orgGateway(): FakeFlowGateway {
  const definitions = [
    [ORDER, 'Order_Flow', orderVersion],
    [SCREEN, 'Screen_Flow', flowVersion(SCREEN, 1, 'Active').id],
    [INACTIVE, 'Inactive_Flow', null],
  ].map(([id, apiName, activeVersionId]) =>
    flowDefinition({
      id: id ?? '',
      apiName: apiName ?? '',
      activeVersionId: activeVersionId ?? null,
      latestVersionId: null,
    })
  );
  const gateway = new FakeFlowGateway(definitions, versions);
  gateway.metadata.set(orderVersion, metadata);
  return gateway;
}

function record(id: string, overrides: Partial<FlowCoverageRecord> = {}): FlowCoverageRecord {
  return { id, versionId: orderVersion, kind: 'apex', name: 'OrderTest.run', stale: false, ...overrides };
}

class FakeCoverageGateway implements FlowCoverageGateway {
  public constructor(
    private readonly records: FlowCoverageRecord[],
    private readonly elements: Record<string, string[]>
  ) {}

  public async findCoverage(versionIds: ReadonlyArray<string>): Promise<FlowCoverageRecord[]> {
    return this.records.filter((item) => versionIds.includes(item.versionId));
  }

  public async findCoveredElements(
    coverageIds: ReadonlyArray<string>
  ): Promise<Array<{ versionId: string; element: string }>> {
    return coverageIds.flatMap((id) =>
      (this.elements[id] ?? []).map((element) => ({ versionId: orderVersion, element }))
    );
  }
}

async function measure(coverage: FakeCoverageGateway, minimumCoverage = 0): ReturnType<FlowCoverageService['measure']> {
  return new FlowCoverageService(orgGateway(), coverage).measure({ apiNames: [], targetOrg: 'org', minimumCoverage });
}

describe('FlowCoverageService', (): void => {
  it('combines tests without counting an element twice and lists untested paths', async (): Promise<void> => {
    const coverage = new FakeCoverageGateway([record('one'), record('two', { kind: 'flow', name: 'Approves_Order' })], {
      one: ['Check_Status', 'Send_Email'],
      two: ['Check_Status', 'Send_Email', 'start', 'Removed_Element'],
    });
    const [flow] = (await measure(coverage)).flows;
    expect(flow).to.deep.include({ elements: 4, coveredElements: 2, coverage: 50, staleTests: 0 });
    expect(flow?.tests).to.deep.equal([
      { kind: 'apex', name: 'OrderTest.run' },
      { kind: 'flow', name: 'Approves_Order' },
    ]);
    expect(flow?.uncoveredElements).to.have.members(['Log_Rejection', 'Notify']);
    expect(flow?.uncoveredPaths.map(({ source, target }) => [source, target])).to.deep.equal([
      ['Check_Status', 'Log_Rejection'],
    ]);
  });

  it('matches Apex coverage, where Salesforce lower-cases element names', async (): Promise<void> => {
    const coverage = new FakeCoverageGateway([record('one')], { one: ['check_status', 'send_email'] });
    const [flow] = (await measure(coverage)).flows;
    expect(flow).to.deep.include({ coveredElements: 2, coverage: 50 });
    expect(flow?.uncoveredElements).to.have.members(['Log_Rejection', 'Notify']);
  });

  it('reports Flows without tests, and leaves out screen and inactive Flows', async (): Promise<void> => {
    const result = await measure(new FakeCoverageGateway([], {}));
    expect(result).to.include({ flowsMeasured: 1, flowsWithoutTests: 1, flowsBelowMinimum: 0 });
    expect(result.screenFlowsSkipped).to.deep.equal(['Screen_Flow']);
    expect(result.flows[0]).to.include({ flow: 'Order_Flow', coverage: 0 });
    expect(result.flows[0]?.uncoveredPaths.map((path) => path.source)).to.deep.equal(['start']);
  });

  it('does not let stale results satisfy the minimum', async (): Promise<void> => {
    const coverage = new FakeCoverageGateway([record('old', { stale: true })], {
      old: ['Check_Status', 'Send_Email', 'Log_Rejection', 'Notify'],
    });
    const result = await measure(coverage, 80);
    expect(result.flowsBelowMinimum).to.equal(1);
    expect(result.flows[0]).to.include({ coverage: 0, staleTests: 1 });
  });

  it('accepts coverage that exactly meets the minimum', async (): Promise<void> => {
    const coverage = new FakeCoverageGateway([record('one')], { one: ['Check_Status', 'Send_Email', 'Notify'] });
    expect((await measure(coverage, 75)).flowsBelowMinimum).to.equal(0);
    expect((await measure(coverage, 76)).flowsBelowMinimum).to.equal(1);
  });
});
