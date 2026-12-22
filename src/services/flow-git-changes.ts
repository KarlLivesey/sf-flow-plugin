/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { execFile } from 'node:child_process';
import { basename, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

import { flowSourceInvalid } from '../errors/flow-errors.js';
import { flowGitEnvironment } from '../utils/flow-git-environment.js';

const execute = promisify(execFile);
const FLOW_SOURCE_SUFFIX = '.flow-meta.xml';
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export interface FlowGitFile {
  /** Qualified Flow name taken from the filename. */
  name: string;
  /** Path from the repository root, as Git records it. */
  path: string;
  /** Whether the file exists in the revision being compared with. */
  existedBefore: boolean;
}

export interface FlowGitChanges {
  root: string;
  files: FlowGitFile[];
}

function withinDirectory(directory: string, file: string): boolean {
  const relativeFile = relative(directory, file);
  return relativeFile !== '..' && !relativeFile.startsWith(`..${sep}`) && !relativeFile.startsWith(sep);
}

async function gitText(directory: string, args: string[]): Promise<string> {
  const options = { cwd: directory, env: flowGitEnvironment(), maxBuffer: MAX_OUTPUT_BYTES };
  return (await execute('git', args, options)).stdout;
}

export async function resolveGitCommit(directory: string, reference: string): Promise<string> {
  return (await gitText(directory, ['rev-parse', '--verify', '--end-of-options', `${reference}^{commit}`])).trim();
}

/** The commit a branch started from, so later work on the base branch is not reported as a change. */
export async function resolveGitMergeBase(directory: string, reference: string): Promise<string> {
  const commit = await resolveGitCommit(directory, reference).catch((error: unknown) => {
    throw flowSourceInvalid(`Git could not find "${reference}" in the source directory's repository.`, error);
  });
  return gitText(directory, ['merge-base', commit, 'HEAD']).then(
    (output) => output.trim(),
    (error: unknown) => {
      throw flowSourceInvalid(
        `Git found no commit shared by "${reference}" and HEAD. In CI, fetch the full history (for GitHub Actions checkout, "fetch-depth: 0").`,
        error
      );
    }
  );
}

/** Tracked Flow files under a directory that differ from a commit. A rename is a deletion plus an addition. */
export async function changedFlowFiles(directory: string, commit: string): Promise<FlowGitChanges> {
  const root = (await gitText(directory, ['rev-parse', '--show-toplevel'])).trim();
  const output = await gitText(directory, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--no-relative',
    '--name-status',
    '--no-renames',
    '-z',
    commit,
    '--',
  ]);
  const fields = output.split('\0');
  const files = fields.flatMap((status, index) => {
    const path = fields[index + 1];
    return index % 2 === 0 && path !== undefined ? [{ status, path }] : [];
  });
  return {
    root,
    files: files
      .filter(({ path }) => path.endsWith(FLOW_SOURCE_SUFFIX) && withinDirectory(directory, resolve(root, path)))
      .map(({ status, path }) => ({ name: basename(path, FLOW_SOURCE_SUFFIX), path, existedBefore: status !== 'A' })),
  };
}

export async function readGitFile(root: string, commit: string, path: string): Promise<Buffer> {
  const { stdout } = await execute('git', ['cat-file', 'blob', `${commit}:${path}`], {
    cwd: root,
    env: flowGitEnvironment(),
    maxBuffer: MAX_OUTPUT_BYTES,
    encoding: 'buffer',
  });
  return stdout;
}
