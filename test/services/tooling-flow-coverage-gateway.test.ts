/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { ToolingFlowCoverageGateway } from '../../src/services/tooling-flow-coverage-gateway.js';
import { createTestConnection } from '../helpers/command-org.js';
import { commandTestContext as $$ } from '../helpers/command-test-context.js';
import { expectErrorName } from '../helpers/fake-flow-gateway.js';

const VERSION = '301000000000001AAA';
const BASE_FIELDS = ['Id', 'FlowVersionId', 'TestMethodName', 'ApexTestClassId'];

interface CoverageOrg {
  gateway: ToolingFlowCoverageGateway;
  queries: string[];
}

function coverageOrg(fields: string[], records: object[]): CoverageOrg {
  const connection = createTestConnection();
  const queries: string[] = [];
  $$.SANDBOX.stub(connection.tooling, 'describe').resolves({ fields: fields.map((name) => ({ name })) } as never);
  $$.SANDBOX.stub(connection.tooling, 'query').callsFake((async (soql: string) => {
    queries.push(soql);
    return { done: true, totalSize: records.length, records };
  }) as never);
  return { gateway: new ToolingFlowCoverageGateway(connection), queries };
}

function coverageId(index: number): string {
  return `0Fc${String(index).padStart(12, '0')}AAA`;
}

const apexRecord = {
  Id: coverageId(1),
  FlowVersionId: VERSION,
  TestMethodName: 'approves',
  ApexTestClass: { Name: 'OrderTest' },
};

describe('ToolingFlowCoverageGateway', (): void => {
  it('omits fields that an older API version does not have', async (): Promise<void> => {
    const { gateway, queries } = coverageOrg(BASE_FIELDS, [apexRecord]);
    expect(await gateway.findCoverage([VERSION])).to.deep.equal([
      { id: coverageId(1), versionId: VERSION, stale: false, kind: 'apex', name: 'OrderTest.approves' },
    ]);
    expect(queries[0]).to.not.contain('FlowTest.DeveloperName').and.not.contain('IsStale');
  });

  it('reads Flow tests and staleness when they are available', async (): Promise<void> => {
    const { gateway, queries } = coverageOrg(
      [...BASE_FIELDS, 'FlowTestId', 'IsStale'],
      [
        { ...apexRecord, IsStale: true, FlowTest: null },
        { ...apexRecord, ApexTestClass: null, TestMethodName: null, FlowTest: { DeveloperName: 'Approves_Order' } },
      ]
    );
    const records = await gateway.findCoverage([VERSION]);
    expect(records.map(({ kind, name, stale }) => [kind, name, stale])).to.deep.equal([
      ['apex', 'OrderTest.approves', true],
      ['flow', 'Approves_Order', false],
    ]);
    expect(queries[0]).to.contain('FlowTest.DeveloperName').and.contain('IsStale');
  });

  it('splits large ID lists and does not query without IDs', async (): Promise<void> => {
    const { gateway, queries } = coverageOrg(BASE_FIELDS, [{ FlowVersionId: VERSION, ElementName: 'Send_Email' }]);
    expect(await gateway.findCoveredElements([])).to.deep.equal([]);
    expect(queries).to.deep.equal([]);
    await gateway.findCoveredElements(Array.from({ length: 250 }, (_, index) => coverageId(index)));
    expect(queries).to.have.length(3);
  });

  it('rejects IDs that are not Salesforce record IDs', async (): Promise<void> => {
    const { gateway } = coverageOrg(BASE_FIELDS, []);
    await expectErrorName(gateway.findCoveredElements(["x' OR Id != '"]), 'FlowQueryFailed');
  });

  it('explains when coverage cannot be read', async (): Promise<void> => {
    const connection = createTestConnection();
    $$.SANDBOX.stub(connection.tooling, 'describe').rejects(new Error('NOT_FOUND'));
    await expectErrorName(new ToolingFlowCoverageGateway(connection).findCoverage([VERSION]), 'FlowCoverageFailed');
  });
});
