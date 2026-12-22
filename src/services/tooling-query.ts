/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { Connection } from '@salesforce/core';
import type { z } from 'zod';

import { flowQueryFailed } from '../errors/flow-errors.js';
import { salesforceIdSchema, toolingQueryResultSchema } from '../schemas/flow.js';
import type { ToolingQueryResult } from '../types/flow.js';
import { boundedMap } from '../utils/bounded-map.js';

const IDS_PER_QUERY = 100;
const QUERY_CONCURRENCY = 4;

type QueryClient = Pick<Connection, 'query' | 'queryMore'>;
type QueryRunner = (connection: Connection, soql: string) => Promise<ReadonlyArray<unknown>>;

export function parseSalesforceValue<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw flowQueryFailed(`Salesforce returned a malformed ${label}.`);
  }
  return result.data;
}

function parseQueryResult(value: unknown): ToolingQueryResult<unknown> {
  const result = parseSalesforceValue(toolingQueryResultSchema, value, 'query result');
  const { done, totalSize, records, nextRecordsUrl } = result;
  return nextRecordsUrl === undefined ? { done, totalSize, records } : { done, totalSize, records, nextRecordsUrl };
}

async function collectPages(
  client: QueryClient,
  page: ToolingQueryResult<unknown>,
  accumulated: ReadonlyArray<unknown>
): Promise<ReadonlyArray<unknown>> {
  const records = [...accumulated, ...page.records];
  if (page.done) {
    return records;
  }
  if (page.nextRecordsUrl === undefined) {
    throw flowQueryFailed('Salesforce omitted the URL for the next query page.');
  }
  const nextPage: unknown = await client.queryMore(page.nextRecordsUrl);
  return collectPages(client, parseQueryResult(nextPage), records);
}

async function queryAll(client: QueryClient, soql: string, api: string): Promise<ReadonlyArray<unknown>> {
  try {
    const firstPage: unknown = await client.query(soql);
    return await collectPages(client, parseQueryResult(firstPage), []);
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'FlowQueryFailed') {
      throw error;
    }
    throw flowQueryFailed(`The Salesforce ${api} query failed.`, error);
  }
}

/** Run a Tooling API query and return the records from every page. */
export async function queryAllTooling(connection: Connection, soql: string): Promise<ReadonlyArray<unknown>> {
  return queryAll(connection.tooling, soql, 'Tooling API');
}

/** Run a query on org data, rather than metadata, and return the records from every page. */
export async function queryAllData(connection: Connection, soql: string): Promise<ReadonlyArray<unknown>> {
  return queryAll(connection, soql, 'REST API');
}

export function idChunks(ids: ReadonlyArray<string>, size = IDS_PER_QUERY): string[][] {
  const unique = [...new Set(ids)];
  return Array.from({ length: Math.ceil(unique.length / size) }, (_, index) =>
    unique.slice(index * size, (index + 1) * size)
  );
}

function idList(ids: ReadonlyArray<string>): string {
  return ids.map((id) => `'${parseSalesforceValue(salesforceIdSchema, id, 'record ID')}'`).join(', ');
}

/** Query records by ID in chunks, so that a long list stays within SOQL and URL limits. */
export async function queryByIds(
  connection: Connection,
  ids: ReadonlyArray<string>,
  { run, soql }: { run: QueryRunner; soql: (ids: string) => string }
): Promise<unknown[]> {
  const pages = await boundedMap(idChunks(ids), QUERY_CONCURRENCY, async (chunk) =>
    run(connection, soql(idList(chunk)))
  );
  return pages.flat();
}
