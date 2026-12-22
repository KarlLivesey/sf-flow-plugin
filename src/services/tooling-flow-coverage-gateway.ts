/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { Connection } from '@salesforce/core';
import { z } from 'zod';

import { flowCoverageFailed } from '../errors/flow-release-errors.js';
import { salesforceIdSchema } from '../schemas/flow.js';
import type { FlowCoverageGateway, FlowCoverageRecord } from '../types/flow-coverage.js';
import { boundedMap } from '../utils/bounded-map.js';
import { parseSalesforceValue, queryAllTooling } from './tooling-query.js';

const COVERAGE_OBJECT = 'FlowTestCoverage';
const IDS_PER_QUERY = 100;
const QUERY_CONCURRENCY = 4;

const describeSchema = z.object({ fields: z.array(z.object({ name: z.string() })) });

const coverageSchema = z.object({
  Id: salesforceIdSchema,
  FlowVersionId: salesforceIdSchema,
  TestMethodName: z.string().nullable(),
  ApexTestClass: z.object({ Name: z.string() }).nullable(),
  FlowTest: z.object({ DeveloperName: z.string() }).nullish(),
  IsStale: z.boolean().nullish(),
});

const elementSchema = z.object({ FlowVersionId: salesforceIdSchema, ElementName: z.string().min(1) });

function idList(ids: ReadonlyArray<string>): string {
  return ids.map((id) => `'${parseSalesforceValue(salesforceIdSchema, id, 'record ID')}'`).join(', ');
}

function chunks(ids: ReadonlyArray<string>): string[][] {
  const unique = [...new Set(ids)];
  return Array.from({ length: Math.ceil(unique.length / IDS_PER_QUERY) }, (_, index) =>
    unique.slice(index * IDS_PER_QUERY, (index + 1) * IDS_PER_QUERY)
  );
}

function parseCoverage(value: unknown): FlowCoverageRecord {
  const external = parseSalesforceValue(coverageSchema, value, 'FlowTestCoverage record');
  const base = { id: external.Id, versionId: external.FlowVersionId, stale: external.IsStale === true };
  if (external.FlowTest !== null && external.FlowTest !== undefined) {
    return { ...base, kind: 'flow', name: external.FlowTest.DeveloperName };
  }
  const className = external.ApexTestClass?.Name ?? 'Unknown test';
  return {
    ...base,
    kind: 'apex',
    name: external.TestMethodName === null ? className : `${className}.${external.TestMethodName}`,
  };
}

export class ToolingFlowCoverageGateway implements FlowCoverageGateway {
  public constructor(private readonly connection: Connection) {}

  public async findCoverage(versionIds: ReadonlyArray<string>): Promise<FlowCoverageRecord[]> {
    const fields = await this.coverageFields();
    const records = await this.queryByIds(
      versionIds,
      (ids) => `SELECT ${fields.join(', ')} FROM ${COVERAGE_OBJECT} WHERE FlowVersionId IN (${ids})`
    );
    return records.map(parseCoverage);
  }

  public async findCoveredElements(
    coverageIds: ReadonlyArray<string>
  ): Promise<Array<{ versionId: string; element: string }>> {
    const records = await this.queryByIds(
      coverageIds,
      (ids) => `SELECT FlowVersionId, ElementName FROM FlowElementTestCoverage WHERE FlowTestCoverageId IN (${ids})`
    );
    return records.map((record) => {
      const external = parseSalesforceValue(elementSchema, record, 'FlowElementTestCoverage record');
      return { versionId: external.FlowVersionId, element: external.ElementName };
    });
  }

  /** Flow test and staleness fields are missing from older API versions, and SOQL rejects unknown fields. */
  private async coverageFields(): Promise<string[]> {
    const base = ['Id', 'FlowVersionId', 'TestMethodName', 'ApexTestClass.Name'];
    try {
      const response: unknown = await this.connection.tooling.describe(COVERAGE_OBJECT);
      const available = new Set(describeSchema.parse(response).fields.map((field) => field.name));
      return [
        ...base,
        ...(available.has('FlowTestId') ? ['FlowTest.DeveloperName'] : []),
        ...(available.has('IsStale') ? ['IsStale'] : []),
      ];
    } catch (error: unknown) {
      throw flowCoverageFailed('The Salesforce Tooling API could not describe Flow test coverage.', error);
    }
  }

  private async queryByIds(ids: ReadonlyArray<string>, soql: (ids: string) => string): Promise<unknown[]> {
    const pages = await boundedMap(chunks(ids), QUERY_CONCURRENCY, async (chunk) =>
      queryAllTooling(this.connection, soql(idList(chunk)))
    );
    return pages.flat();
  }
}
