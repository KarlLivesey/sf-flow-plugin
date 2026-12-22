/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { inspectFlowTriggerOrder } from '../../src/services/flow-trigger-order-service.js';
import type { JsonObject } from '../../src/types/flow-analysis.js';
import type { FlowDocument } from '../../src/types/flow-document.js';
import type { FlowTriggerOrderEntry } from '../../src/types/flow-trigger-order.js';
import { documentFixture } from '../helpers/flow-document-fixtures.js';

const everything = { objects: [], events: [] };

function triggered(apiName: string, triggerOrder: number | null, start: JsonObject = {}): FlowDocument {
  const document = documentFixture(
    {
      triggerOrder,
      start: {
        object: 'Account',
        triggerType: 'RecordAfterSave',
        recordTriggerType: 'Update',
        connector: { targetReference: 'First' },
        ...start,
      },
    },
    null
  );
  return { ...document, description: { ...document.description, apiName, qualifiedName: apiName } };
}

function placements(flows: ReadonlyArray<FlowTriggerOrderEntry> = []): unknown[] {
  return flows.map(({ flow, position, basis }) => [flow, position, basis]);
}

describe('Flow trigger order', (): void => {
  it('runs low values, then no value, then high values', (): void => {
    const result = inspectFlowTriggerOrder(
      [triggered('Late', 1001), triggered('Blank', null), triggered('Early', 1000), triggered('First', 1)],
      everything
    );
    expect(placements(result.groups[0]?.flows)).to.deep.equal([
      ['First', 1, 'trigger-order'],
      ['Early', 2, 'trigger-order'],
      ['Blank', 3, 'activation-date'],
      ['Late', 4, 'trigger-order'],
    ]);
    expect(result.unorderedGroups).to.equal(0);
  });

  it('uses the API name for shared values', (): void => {
    const result = inspectFlowTriggerOrder([triggered('B_Flow', 10), triggered('A_Flow', 10)], everything);
    expect(placements(result.groups[0]?.flows)).to.deep.equal([
      ['A_Flow', 1, 'api-name'],
      ['B_Flow', 2, 'api-name'],
    ]);
    expect(result.groups[0]?.ordered).to.equal(true);
  });

  it('does not guess between Flows without a value, but still places the others', (): void => {
    const result = inspectFlowTriggerOrder(
      [triggered('B_Blank', null), triggered('Last', 2000), triggered('A_Blank', null)],
      everything
    );
    expect(placements(result.groups[0]?.flows)).to.deep.equal([
      ['A_Blank', null, 'activation-date'],
      ['B_Blank', null, 'activation-date'],
      ['Last', 3, 'trigger-order'],
    ]);
    expect(result.groups[0]?.ordered).to.equal(false);
    expect(result.unorderedGroups).to.equal(1);
  });
});

describe('Flows with only later paths', (): void => {
  it('sets aside Flows with only later paths, including after an End element re-save', (): void => {
    const scheduledPaths = [{ name: 'Later', connector: { targetReference: 'First' } }];
    const resaved = triggered('Resaved', null, { scheduledPaths, connector: { targetReference: 'END_1' } });
    resaved.metadata.ends = [{ name: 'END_1' }];
    const result = inspectFlowTriggerOrder(
      [
        triggered('Async', null, { scheduledPaths, connector: null }),
        resaved,
        triggered('Now', null, { scheduledPaths }),
      ],
      everything
    );
    expect(placements(result.groups[0]?.flows)).to.deep.equal([
      ['Now', 1, 'activation-date'],
      ['Async', null, 'later-paths'],
      ['Resaved', null, 'later-paths'],
    ]);
    expect(result.unorderedGroups).to.equal(0);
  });
});

describe('Flow trigger order groups', (): void => {
  const documents = [
    triggered('Both', 1, { recordTriggerType: 'CreateAndUpdate' }),
    triggered('Before', 1, { triggerType: 'RecordBeforeSave', recordTriggerType: 'Create' }),
    triggered('Deleting', 1, { triggerType: 'RecordBeforeDelete', recordTriggerType: null }),
    triggered('Contact_Flow', 1, { object: 'Contact' }),
    triggered('Scheduled', null, { triggerType: 'Scheduled' }),
    triggered('Unreadable', null, { recordTriggerType: 'Undelete' }),
  ];

  it('separates objects, events and phases', (): void => {
    const result = inspectFlowTriggerOrder(documents, everything);
    expect(
      result.groups.map(({ object, event, phase, flows }) => [object, event, phase, ...flows.map(({ flow }) => flow)])
    ).to.deep.equal([
      ['Account', 'create', 'before-save', 'Before'],
      ['Account', 'create', 'after-save', 'Both'],
      ['Account', 'update', 'after-save', 'Both'],
      ['Account', 'delete', 'before-delete', 'Deleting'],
      ['Contact', 'update', 'after-save', 'Contact_Flow'],
    ]);
    expect(result).to.include({ flowsScanned: 6, recordTriggeredFlows: 5 });
    expect(result.unrecognised).to.deep.equal(['Unreadable']);
  });

  it('filters by object without regard to case, and by event', (): void => {
    const result = inspectFlowTriggerOrder(documents, { objects: ['account'], events: ['update'] });
    expect(result.groups.map(({ object, event }) => [object, event])).to.deep.equal([['Account', 'update']]);
  });
});
