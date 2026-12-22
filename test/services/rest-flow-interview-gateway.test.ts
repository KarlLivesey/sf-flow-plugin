/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { RestFlowInterviewGateway } from '../../src/services/rest-flow-interview-gateway.js';
import { ToolingFlowApiVersionGateway } from '../../src/services/tooling-flow-api-version-gateway.js';
import { createTestConnection } from '../helpers/command-org.js';
import { commandTestContext as $$ } from '../helpers/command-test-context.js';
import { expectErrorName } from '../helpers/fake-flow-gateway.js';

const VERSION = '301000000000001AAA';
const record = {
  Id: '0Fo000000000001AAA',
  FlowVersionViewId: '301000000000001',
  InterviewStatus: null,
  InterviewLabel: 'Order 1',
  CurrentElement: 'Wait_For_Reply',
  PauseLabel: null,
  Owner: null,
  CreatedDate: '2026-01-01T00:00:00.000+0000',
  LastModifiedDate: '2026-01-02T00:00:00.000+0000',
};

function stubQuery(records: object[]): { connection: ReturnType<typeof createTestConnection>; queries: string[] } {
  const connection = createTestConnection();
  const queries: string[] = [];
  const respond = async (soql: string): Promise<object> => {
    queries.push(soql);
    return { done: true, totalSize: records.length, records };
  };
  $$.SANDBOX.stub(connection, 'query').callsFake(respond as never);
  $$.SANDBOX.stub(connection.tooling, 'query').callsFake(respond as never);
  return { connection, queries };
}

describe('RestFlowInterviewGateway queries', (): void => {
  it('matches both forms of a version ID and treats a missing status as paused', async (): Promise<void> => {
    const { connection, queries } = stubQuery([record]);
    const [found] = await new RestFlowInterviewGateway(connection).findByVersions([VERSION]);
    expect(found).to.include({ status: 'Paused', owner: null, versionId: '301000000000001' });
    expect(queries).to.have.length(1);
    expect(queries[0]).to.contain("FlowVersionViewId IN ('301000000000001AAA', '301000000000001')");
  });

  it('reads every page of an org-wide query', async (): Promise<void> => {
    const { connection } = stubQuery([]);
    (connection.query as unknown as sinon.SinonStub).callsFake(async () => ({
      done: false,
      totalSize: 2,
      records: [record],
      nextRecordsUrl: '/next',
    }));
    const next = $$.SANDBOX.stub(connection, 'queryMore').resolves({
      done: true,
      totalSize: 2,
      records: [record],
    });
    expect(await new RestFlowInterviewGateway(connection).findAll()).to.have.length(2);
    expect(next.firstCall.args[0]).to.equal('/next');
  });

  it('rejects unsafe IDs and malformed records', async (): Promise<void> => {
    const { connection } = stubQuery([{ Id: 'nope' }]);
    const gateway = new RestFlowInterviewGateway(connection);
    await expectErrorName(gateway.findByIds(["x' OR Id != '"]), 'FlowQueryFailed');
    await expectErrorName(gateway.findAll(), 'FlowQueryFailed');
  });
});

describe('RestFlowInterviewGateway deletion', (): void => {
  it('deletes in requests of 200 and reports each refusal', async (): Promise<void> => {
    const connection = createTestConnection();
    const urls: string[] = [];
    connection.request = (async ({ url }: { url: string }) => {
      urls.push(url);
      const ids = new URL(url, 'https://example.com').searchParams.get('ids')?.split(',') ?? [];
      return ids.map((id) =>
        id.endsWith('000AAA')
          ? { id, success: false, errors: [{ message: 'no access' }] }
          : { id, success: true, errors: [] }
      );
    }) as unknown as typeof connection.request;
    const ids = Array.from({ length: 250 }, (_, index) => `0Fo${String(index).padStart(12, '0')}AAA`);
    const results = await new RestFlowInterviewGateway(connection).deleteInterviews(ids);
    expect(urls).to.have.length(2);
    expect(results).to.have.length(250);
    expect(results.filter(({ error }) => error !== null)).to.deep.equal([{ id: ids[0], error: 'no access' }]);
  });

  it('records a failed request against every interview in it', async (): Promise<void> => {
    const connection = createTestConnection();
    connection.request = (async () => {
      throw new Error('socket closed');
    }) as unknown as typeof connection.request;
    const results = await new RestFlowInterviewGateway(connection).deleteInterviews([record.Id]);
    expect(results).to.deep.equal([{ id: record.Id, error: 'socket closed' }]);
  });

  it('needs delete access to interviews', async (): Promise<void> => {
    const connection = createTestConnection();
    const describe = $$.SANDBOX.stub(connection, 'describe').resolves({ deletable: false } as never);
    const gateway = new RestFlowInterviewGateway(connection);
    await expectErrorName(gateway.assertDeletable(), 'FlowMutationPermissionDenied');
    describe.resolves({ deletable: true } as never);
    await gateway.assertDeletable();
    describe.rejects(new Error('offline'));
    await expectErrorName(gateway.assertDeletable(), 'FlowQueryFailed');
  });
});

describe('ToolingFlowApiVersionGateway', (): void => {
  it('reads a missing or zero API version as not recorded', async (): Promise<void> => {
    const other = '301000000000002AAA';
    const { connection, queries } = stubQuery([
      { Id: VERSION, ApiVersion: 58 },
      { Id: other, ApiVersion: 0 },
    ]);
    const versions = await new ToolingFlowApiVersionGateway(connection).findApiVersions([VERSION, other]);
    expect([...versions]).to.deep.equal([
      [VERSION, 58],
      [other, null],
    ]);
    expect(queries[0]).to.match(/^SELECT Id, ApiVersion FROM Flow WHERE Id IN /);
  });
});
