/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { Connection } from '@salesforce/core';
import type { z } from 'zod';

import { flowQueryFailed } from '../errors/flow-errors.js';
import { toolingQueryResultSchema } from '../schemas/flow.js';
import type { ToolingQueryResult } from '../types/flow.js';

export function parseSalesforceValue<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw flowQueryFailed(`Salesforce returned a malformed ${label}.`);
  }
  return result.data;
}

function parseQueryResult(value: unknown): ToolingQueryResult<unknown> {
  const result = parseSalesforceValue(toolingQueryResultSchema, value, 'Tooling API query result');
  const { done, totalSize, records, nextRecordsUrl } = result;
  return nextRecordsUrl === undefined ? { done, totalSize, records } : { done, totalSize, records, nextRecordsUrl };
}

async function collectPages(
  connection: Connection,
  page: ToolingQueryResult<unknown>,
  accumulated: ReadonlyArray<unknown>
): Promise<ReadonlyArray<unknown>> {
  const records = [...accumulated, ...page.records];
  if (page.done) {
    return records;
  }
  if (page.nextRecordsUrl === undefined) {
    throw flowQueryFailed('Salesforce omitted the URL for the next Tooling API query page.');
  }
  const nextPage: unknown = await connection.tooling.queryMore(page.nextRecordsUrl);
  return collectPages(connection, parseQueryResult(nextPage), records);
}

/** Run a Tooling API query and return the records from every page. */
export async function queryAllTooling(connection: Connection, soql: string): Promise<ReadonlyArray<unknown>> {
  try {
    const firstPage: unknown = await connection.tooling.query(soql);
    return await collectPages(connection, parseQueryResult(firstPage), []);
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'FlowQueryFailed') {
      throw error;
    }
    throw flowQueryFailed('The Salesforce Tooling API query failed.', error);
  }
}
