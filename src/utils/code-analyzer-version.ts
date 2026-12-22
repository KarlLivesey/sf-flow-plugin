/*
 * Copyright (c) 2026, Karl Livesey.
 * All rights reserved.
 * Licensed under the BSD 3-Clause license.
 * For full license text, see LICENSE.txt file in the repo root or https://opensource.org/licenses/BSD-3-Clause
 */
import { z } from 'zod';

export const CODE_ANALYZER_PLUGIN = '@salesforce/plugin-code-analyzer';

/** Earlier releases skip Flows containing API 68.0 End elements and still report success. */
export const MINIMUM_CODE_ANALYZER_VERSION = '5.17.0';

const INSTALLED_PLUGIN_TYPES = new Set(['core', 'user', 'link']);

export interface InstalledCodeAnalyzer {
  version: string | null;
}

/** Find the installed Code Analyzer in "sf plugins --json" output, ignoring just-in-time placeholders. */
export const installedCodeAnalyzerSchema = z
  .array(
    z
      .object({
        name: z.string().optional(),
        alias: z.string().optional(),
        type: z.string(),
        version: z.string().optional(),
      })
      .loose()
  )
  .transform((plugins): InstalledCodeAnalyzer | null => {
    const installed = plugins.find(
      (plugin) =>
        INSTALLED_PLUGIN_TYPES.has(plugin.type) &&
        [plugin.name, plugin.alias].some((name) => name === CODE_ANALYZER_PLUGIN || name === 'code-analyzer')
    );
    return installed === undefined ? null : { version: installed.version ?? null };
  });

function parseVersion(version: string): { release: number[]; prerelease: boolean } | null {
  const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u.exec(version);
  return match === null ? null : { release: match.slice(1, 4).map(Number), prerelease: match[4] !== undefined };
}

/** An unreadable version is unsupported: linting must not pass on an analyser that might skip Flows. */
export function isSupportedCodeAnalyzerVersion(version: string | null): boolean {
  const actual = version === null ? null : parseVersion(version);
  const minimum = parseVersion(MINIMUM_CODE_ANALYZER_VERSION);
  if (actual === null || minimum === null) {
    return false;
  }
  const difference = actual.release
    .map((part, index) => part - (minimum.release[index] ?? 0))
    .find((part) => part !== 0);
  return difference === undefined ? !actual.prerelease : difference > 0;
}
