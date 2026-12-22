/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { expect } from 'chai';

import { inspectFlowImpact } from '../../src/services/flow-impact-service.js';
import type { JsonObject } from '../../src/types/flow-analysis.js';
import type { FlowDocument } from '../../src/types/flow-document.js';
import type { FlowImpactResult } from '../../src/types/flow-impact.js';
import { documentFixture } from '../helpers/flow-document-fixtures.js';

const STATUS = { kind: 'field', object: 'Account', field: 'Status__c' } as const;

function flow(name: string, metadata: JsonObject = {}, namespace: string | null = null): FlowDocument {
  const document = documentFixture(metadata, namespace);
  const qualifiedName = namespace === null ? name : `${namespace}__${name}`;
  return { ...document, description: { ...document.description, apiName: name, qualifiedName } };
}

function certainty(metadata: JsonObject): string {
  return inspectFlowImpact([flow('Root', metadata)], STATUS).flows[0]?.certainty ?? 'none';
}

function relations(result: FlowImpactResult): string[][] {
  return result.flows.map((entry) => [entry.relation, entry.certainty, ...entry.path]);
}

const accountTrigger = { object: 'Account', triggerType: 'RecordAfterSave' };
const formula = (expression: string): JsonObject => ({ formulas: [{ name: 'F', dataType: 'String', expression }] });

const fieldCases: Array<[string, JsonObject, string]> = [
  [
    'a filter on the object',
    { recordLookups: [{ name: 'Get', object: 'Account', filters: [{ field: 'Status__c' }] }] },
    'confirmed',
  ],
  ['another object', { recordLookups: [{ name: 'Get', object: 'Case', filters: [{ field: 'Status__c' }] }] }, 'none'],
  [
    'different letter case',
    { recordLookups: [{ name: 'Get', object: 'account', queriedFields: ['status__C'] }] },
    'confirmed',
  ],
  [
    'a longer field name',
    { recordLookups: [{ name: 'Get', object: 'Account', queriedFields: ['Status__c_Old'] }] },
    'none',
  ],
  [
    'a formula on the triggering record',
    { start: accountTrigger, ...formula('ISPICKVAL({!$Record.Status__c}, "x")') },
    'confirmed',
  ],
  ['the prior record', { start: accountTrigger, ...formula('{!$Record__Prior.Status__c}') }, 'confirmed'],
  ['a trigger on another object', { start: { object: 'Case' }, ...formula('{!$Record.Status__c}') }, 'none'],
  ['a relationship', { start: { object: 'Contact' }, ...formula('{!$Record.Account.Status__c}') }, 'possible'],
  [
    'a merge field in text',
    { start: accountTrigger, textTemplates: [{ name: 'T', text: 'Now {!$Record.Status__c}.' }] },
    'confirmed',
  ],
  ['plain text', { start: accountTrigger, textTemplates: [{ name: 'T', text: 'The Status__c field' }] }, 'none'],
  [
    'an update through the record',
    {
      start: accountTrigger,
      recordUpdates: [{ name: 'U', inputReference: '$Record', inputAssignments: [{ field: 'Status__c' }] }],
    },
    'confirmed',
  ],
  [
    'the current user',
    { assignments: [{ name: 'A', assignmentItems: [{ value: { elementReference: '$User.Status__c' } }] }] },
    'none',
  ],
  [
    'an untyped source',
    { assignments: [{ name: 'A', assignmentItems: [{ value: { elementReference: 'Unknown.Status__c' } }] }] },
    'possible',
  ],
  [
    'a picklist',
    { dynamicChoiceSets: [{ name: 'P', picklistObject: 'Account', picklistField: 'Status__c' }] },
    'confirmed',
  ],
];

describe('Field impact', (): void => {
  for (const [label, metadata, expected] of fieldCases) {
    it(`reports ${expected} for ${label}`, (): void => {
      expect(certainty(metadata)).to.equal(expected);
    });
  }

  it('follows a loop to the object of its collection', (): void => {
    const looped = (object: string): JsonObject => ({
      loops: [{ name: 'Each', collectionReference: 'Filtered' }],
      collectionProcessors: [{ name: 'Filtered', collectionReference: 'Get' }],
      recordLookups: [{ name: 'Get', object }],
      assignments: [{ name: 'A', assignmentItems: [{ assignToReference: 'Each.Status__c' }] }],
    });
    expect(certainty(looped('Account'))).to.equal('confirmed');
    expect(certainty(looped('Case'))).to.equal('none');
  });
});

const usesField = { recordLookups: [{ name: 'Get', object: 'Account', queriedFields: ['Status__c'] }] };
const calls = (flowName: string): JsonObject => ({ subflows: [{ name: 'Call', flowName }] });

describe('Parent Flow impact', (): void => {
  it('finds parents through several levels and survives call cycles', (): void => {
    const cycle = {
      subflows: [
        { name: 'A', flowName: 'Child' },
        { name: 'B', flowName: 'Top' },
      ],
    };
    const result = inspectFlowImpact(
      [flow('Top', calls('Middle')), flow('Middle', cycle), flow('Child', usesField), flow('Other')],
      STATUS
    );
    expect(result).to.include({ flowsScanned: 4, direct: 1, parents: 2 });
    expect(relations(result)).to.deep.equal([
      ['direct', 'confirmed', 'Child'],
      ['parent', 'confirmed', 'Top', 'Middle', 'Child'],
      ['parent', 'confirmed', 'Middle', 'Child'],
    ]);
  });

  it('resolves an unqualified call within the caller namespace', (): void => {
    const flows = [flow('Child', usesField), flow('Parent', calls('Child'), 'pkg'), flow('Local', calls('Child'))];
    expect(relations(inspectFlowImpact(flows, STATUS)).slice(1)).to.deep.equal([
      ['parent', 'confirmed', 'Local', 'Child'],
    ]);
  });
});

describe('Parent Flow impact routes', (): void => {
  it('includes processes and orchestrations that launch the Flow', (): void => {
    const process = { actionCalls: [{ name: 'Launch', actionType: 'flow', actionName: 'Child' }] };
    const orchestration = {
      orchestratedStages: [
        { name: 'S', stageSteps: [{ name: 'T', actionType: 'stepBackground', actionName: 'Child' }] },
      ],
    };
    const result = inspectFlowImpact(
      [flow('Child', usesField), flow('Process', process), flow('Orchestration', orchestration)],
      STATUS
    );
    expect(result.parents).to.equal(2);
  });

  it('prefers a confirmed route over a nearer possible one', (): void => {
    const possible = { ...formula('{!Unknown.Status__c}') };
    const both = {
      subflows: [
        { name: 'A', flowName: 'Maybe' },
        { name: 'B', flowName: 'Middle' },
      ],
    };
    const result = inspectFlowImpact(
      [flow('Top', both), flow('Maybe', possible), flow('Middle', calls('Sure')), flow('Sure', usesField)],
      STATUS
    );
    expect(result.flows.find((entry) => entry.flow === 'Top')).to.deep.include({
      certainty: 'confirmed',
      path: ['Top', 'Middle', 'Sure'],
    });
  });
});

describe('Apex class impact', (): void => {
  const action = (actionType: string, actionName: string): JsonObject => ({
    actionCalls: [{ name: 'Run', actionType, actionName }],
  });
  const uses = (metadata: JsonObject, className: string): number =>
    inspectFlowImpact([flow('Root', metadata)], { kind: 'apex', className }).direct;

  it('matches whole class names in actions and variables', (): void => {
    const variable = {
      variables: [
        { name: 'V', dataType: 'Apex', apexClass: 'OrderAction', isCollection: false, isInput: false, isOutput: false },
      ],
    };
    expect(uses(action('apex', 'OrderAction'), 'orderaction')).to.equal(1);
    expect(uses(variable, 'OrderAction')).to.equal(1);
    expect(uses(action('apex', 'OrderActionV2'), 'OrderAction')).to.equal(0);
  });

  it('ignores a standard action with the same name', (): void => {
    expect(uses(action('emailSimple', 'OrderAction'), 'OrderAction')).to.equal(0);
  });

  it('accepts either namespace separator', (): void => {
    expect(uses(action('apex', 'pkg__OrderAction'), 'pkg.OrderAction')).to.equal(1);
  });
});
