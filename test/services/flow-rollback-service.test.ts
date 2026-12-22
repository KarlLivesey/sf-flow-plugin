/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { FlowRollbackService, type FlowRollbackSnapshot } from '../../src/services/flow-rollback-service.js';
import type { JsonObject } from '../../src/types/flow-analysis.js';
import type { FlowRollbackRequest } from '../../src/types/flow-rollback.js';
import { expectErrorName, FakeFlowGateway, flowDefinition, flowVersion } from '../helpers/fake-flow-gateway.js';

const ORG = 'admin@example.com';
const FLOWS = [
  { id: '300000000000001', apiName: 'Order_Flow' },
  { id: '300000000000002', apiName: 'Refund_Flow' },
];

function metadata(overrides: JsonObject = {}): JsonObject {
  return {
    label: 'Flow',
    processType: 'AutoLaunchedFlow',
    status: 'Obsolete',
    assignments: [{ name: 'Set_Status', connector: null }],
    ...overrides,
  };
}

/** Version 1 was active at capture; version 2 has since replaced it, leaving version 1 Obsolete. */
function orgGateway(flows = FLOWS): FakeFlowGateway {
  const versions = flows.flatMap(({ id }) => [flowVersion(id, 1, 'Obsolete'), flowVersion(id, 2, 'Active')]);
  const definitions = flows.map(({ id, apiName }) => {
    const active = flowVersion(id, 2, 'Active').id;
    return flowDefinition({ id, apiName, activeVersionId: active, latestVersionId: active });
  });
  const gateway = new FakeFlowGateway(definitions, versions);
  versions.forEach((version) => gateway.metadata.set(version.id, metadata()));
  return gateway;
}

function snapshot(statuses = ['Active', 'Active']): FlowRollbackSnapshot {
  return {
    manifest: {
      schemaVersion: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
      targetOrg: ORG,
      versionSelector: 'active',
      selection: { apiNames: [], namespace: null },
      flows: FLOWS.map(({ apiName }, index) => ({
        apiName,
        namespace: null,
        version: 1,
        status: statuses[index] ?? 'Active',
        file: `flows/${apiName}.flow-meta.xml`,
        sha256: '0'.repeat(64),
      })),
    },
    sources: FLOWS.map(({ apiName }) => ({
      apiName,
      namespace: null,
      metadata: metadata({ status: 'Active' }),
    })) as never,
  };
}

function request(overrides: Partial<FlowRollbackRequest> = {}): FlowRollbackRequest {
  return { apiNames: ['Order_Flow'], targetOrg: ORG, dryRun: false, ...overrides };
}

describe('FlowRollbackService', (): void => {
  it('reactivates the captured version and verifies it', async (): Promise<void> => {
    const gateway = orgGateway();
    const result = await new FlowRollbackService(gateway).rollback(snapshot(), request());
    expect(gateway.updates).to.deep.equal([{ definitionId: FLOWS[0]?.id, versionNumber: 1 }]);
    expect(result.changed).to.equal(true);
    expect(result.flows).to.deep.equal([
      { flow: 'Order_Flow', previousActiveVersion: 2, activeVersion: 1, changed: true },
    ]);
  });

  it('checks everything but changes nothing in a dry run', async (): Promise<void> => {
    const gateway = orgGateway();
    const result = await new FlowRollbackService(gateway).rollback(snapshot(), request({ apiNames: [], dryRun: true }));
    expect(gateway.updates).to.deep.equal([]);
    expect(gateway.permissionChecks).to.have.length(2);
    expect(result.changed).to.equal(false);
    expect(result.flows.map((flow) => flow.activeVersion)).to.deep.equal([1, 1]);
  });

  it('ignores End elements added by a re-save', async (): Promise<void> => {
    const gateway = orgGateway();
    const resaved = metadata({
      assignments: [{ name: 'Set_Status', connector: { targetReference: 'END_1' } }],
      ends: [{ name: 'END_1' }],
    });
    gateway.metadata.set(flowVersion('300000000000001', 1, 'Obsolete').id, resaved);
    expect((await new FlowRollbackService(gateway).rollback(snapshot(), request())).changed).to.equal(true);
  });

  it('skips Flows captured without an active version when rolling back all', async (): Promise<void> => {
    const result = await new FlowRollbackService(orgGateway()).rollback(
      snapshot(['Active', 'Draft']),
      request({ apiNames: [] })
    );
    expect(result.skipped).to.deep.equal(['Refund_Flow']);
    expect(result.flows.map((flow) => flow.flow)).to.deep.equal(['Order_Flow']);
  });
});

describe('FlowRollbackService refusals', (): void => {
  it('changes no Flow when any captured version has been edited', async (): Promise<void> => {
    const gateway = orgGateway();
    gateway.metadata.set(flowVersion('300000000000002', 1, 'Obsolete').id, metadata({ description: 'Edited' }));
    await expectErrorName(
      new FlowRollbackService(gateway).rollback(snapshot(), request({ apiNames: [] })),
      'FlowRollbackFailed'
    );
    expect(gateway.updates).to.deep.equal([]);
  });

  it('refuses a snapshot from another org', async (): Promise<void> => {
    await expectErrorName(
      new FlowRollbackService(orgGateway()).rollback(snapshot(), request({ targetOrg: 'other@example.com' })),
      'FlowRollbackFailed'
    );
  });

  it('refuses a named Flow that was not active when captured', async (): Promise<void> => {
    await expectErrorName(
      new FlowRollbackService(orgGateway()).rollback(snapshot(['Draft', 'Active']), request()),
      'FlowRollbackFailed'
    );
  });

  it('honours the expected active version, for one Flow only', async (): Promise<void> => {
    const service = new FlowRollbackService(orgGateway());
    await expectErrorName(
      service.rollback(snapshot(), request({ expectedActiveVersion: 5 })),
      'FlowActiveVersionMismatch'
    );
    await expectErrorName(
      service.rollback(snapshot(), request({ apiNames: [], expectedActiveVersion: 2 })),
      'FlowRollbackFailed'
    );
  });
});

describe('FlowRollbackService partial failure', (): void => {
  it('names the Flows already rolled back when a later one fails', async (): Promise<void> => {
    const gateway = orgGateway();
    const activate = gateway.setActiveVersion.bind(gateway);
    gateway.setActiveVersion = async (definitionId, versionNumber): Promise<void> => {
      if (definitionId === '300000000000002') {
        throw new Error('Rejected.');
      }
      await activate(definitionId, versionNumber);
    };
    try {
      await new FlowRollbackService(gateway).rollback(snapshot(), request({ apiNames: [] }));
      expect.fail('Expected FlowRollbackFailed.');
    } catch (error: unknown) {
      expect(error).to.have.property('name', 'FlowRollbackFailed');
      expect(error).to.have.property('message').that.contains('Already rolled back: Order_Flow v1');
    }
  });
});

describe('FlowRollbackService with Flows activated since the snapshot', (): void => {
  const added = { id: '300000000000003', apiName: 'Added_Flow' };
  const all = request({ apiNames: [], deactivateNew: true });

  it('deactivates them after reactivating the captured versions', async (): Promise<void> => {
    const gateway = orgGateway([added, ...FLOWS]);
    const result = await new FlowRollbackService(gateway).rollback(snapshot(), all);
    expect(gateway.updates.map(({ definitionId, versionNumber }) => [definitionId, versionNumber])).to.deep.equal([
      [FLOWS[0]?.id, 1],
      [FLOWS[1]?.id, 1],
      [added.id, null],
    ]);
    expect(result.flows.at(-1)).to.deep.equal({
      flow: 'Added_Flow',
      previousActiveVersion: 2,
      activeVersion: null,
      changed: true,
    });
  });

  it('leaves them active unless asked, and changes nothing in a dry run', async (): Promise<void> => {
    const gateway = orgGateway([added, ...FLOWS]);
    const service = new FlowRollbackService(gateway);
    const planned = await service.rollback(snapshot(), { ...all, dryRun: true });
    expect(planned.flows.map((flow) => flow.flow)).to.deep.equal(['Order_Flow', 'Refund_Flow', 'Added_Flow']);
    expect(planned.changed).to.equal(false);
    expect(gateway.updates).to.deep.equal([]);
    const ordinary = await service.rollback(snapshot(), request({ apiNames: [] }));
    expect(ordinary.flows).to.have.length(2);
  });

  it('refuses a snapshot that does not cover every active Flow', async (): Promise<void> => {
    const partial = snapshot();
    const latest = snapshot();
    partial.manifest.selection.apiNames = ['Order_Flow'];
    latest.manifest.versionSelector = 'latest';
    const gateway = orgGateway([added, ...FLOWS]);
    for (const incomplete of [partial, latest]) {
      // eslint-disable-next-line no-await-in-loop
      await expectErrorName(new FlowRollbackService(gateway).rollback(incomplete, all), 'FlowRollbackFailed');
    }
    expect(gateway.updates).to.deep.equal([]);
  });
});
