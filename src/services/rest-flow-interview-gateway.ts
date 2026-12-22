/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import type { Connection } from '@salesforce/core';
import { z } from 'zod';

import { flowQueryFailed } from '../errors/flow-errors.js';
import { flowInterviewPermissionDenied } from '../errors/flow-release-errors.js';
import { salesforceDateTimeSchema, salesforceIdSchema } from '../schemas/flow.js';
import type { FlowInterviewDeletion, FlowInterviewGateway, FlowInterviewRecord } from '../types/flow-interview.js';
import { shortSalesforceId } from '../utils/flow-interview-matching.js';
import { idChunks, parseSalesforceValue, queryAllData, queryByIds } from './tooling-query.js';

const INTERVIEW_OBJECT = 'FlowInterview';
/** The most records Salesforce deletes in one request. */
const DELETES_PER_REQUEST = 200;
const INTERVIEW_QUERY =
  'SELECT Id, FlowVersionViewId, InterviewStatus, InterviewLabel, CurrentElement, PauseLabel, Owner.Name, ' +
  `CreatedDate, LastModifiedDate FROM ${INTERVIEW_OBJECT}`;

const textSchema = z.string().nullable();

const interviewSchema = z.object({
  Id: salesforceIdSchema,
  FlowVersionViewId: textSchema,
  InterviewStatus: textSchema,
  InterviewLabel: textSchema,
  CurrentElement: textSchema,
  PauseLabel: textSchema,
  Owner: z.object({ Name: textSchema }).nullable(),
  CreatedDate: salesforceDateTimeSchema,
  LastModifiedDate: salesforceDateTimeSchema,
});

const deletionSchema = z.array(
  z.object({ success: z.boolean(), errors: z.array(z.object({ message: z.string() })).nullish() })
);

function parseInterview(value: unknown): FlowInterviewRecord {
  const external = parseSalesforceValue(interviewSchema, value, 'FlowInterview record');
  return {
    id: external.Id,
    versionId: external.FlowVersionViewId,
    // Interviews saved before Salesforce added this field have no status, and Setup shows them as paused.
    status: external.InterviewStatus ?? 'Paused',
    label: external.InterviewLabel,
    currentElement: external.CurrentElement,
    pauseReason: external.PauseLabel,
    owner: external.Owner?.Name ?? null,
    createdDate: external.CreatedDate,
    lastModifiedDate: external.LastModifiedDate,
  };
}

export class RestFlowInterviewGateway implements FlowInterviewGateway {
  public constructor(private readonly connection: Connection) {}

  public async findAll(): Promise<FlowInterviewRecord[]> {
    return (await queryAllData(this.connection, INTERVIEW_QUERY)).map(parseInterview);
  }

  public async findByVersions(versionIds: ReadonlyArray<string>): Promise<FlowInterviewRecord[]> {
    return this.findBy(
      'FlowVersionViewId',
      versionIds.flatMap((id) => [id, shortSalesforceId(id)])
    );
  }

  public async findByIds(ids: ReadonlyArray<string>): Promise<FlowInterviewRecord[]> {
    return this.findBy('Id', ids);
  }

  public async assertDeletable(): Promise<void> {
    const deletable = await this.connection.describe(INTERVIEW_OBJECT).then(
      (description) => description.deletable,
      (error: unknown) => {
        throw flowQueryFailed('Salesforce could not describe Flow interview permissions.', error);
      }
    );
    if (!deletable) {
      throw flowInterviewPermissionDenied();
    }
  }

  /** Attempt every interview, so that one Salesforce refuses does not stop the rest. */
  public async deleteInterviews(ids: ReadonlyArray<string>): Promise<FlowInterviewDeletion[]> {
    return idChunks(ids, DELETES_PER_REQUEST).reduce<Promise<FlowInterviewDeletion[]>>(
      async (previous, chunk) => [...(await previous), ...(await this.deleteChunk(chunk))],
      Promise.resolve([])
    );
  }

  private async deleteChunk(ids: string[]): Promise<FlowInterviewDeletion[]> {
    try {
      const response: unknown = await this.connection.destroy(INTERVIEW_OBJECT, ids);
      const results = parseSalesforceValue(deletionSchema, response, 'FlowInterview deletion result');
      return ids.map((id, index) => {
        const result = results[index];
        const message = result?.errors?.map((error) => error.message).join(' ') ?? '';
        return { id, error: result?.success === true ? null : message || 'Salesforce gave no reason.' };
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return ids.map((id) => ({ id, error: message }));
    }
  }

  private async findBy(field: string, ids: ReadonlyArray<string>): Promise<FlowInterviewRecord[]> {
    const soql = (list: string): string => `${INTERVIEW_QUERY} WHERE ${field} IN (${list})`;
    return (await queryByIds(this.connection, ids, { run: queryAllData, soql })).map(parseInterview);
  }
}
