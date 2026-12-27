import type {
  BrowseDeclaration,
  GooseSourcePlan,
} from '#/api/core/engineering';
import type {
  EngineeringWorksheetView,
  ReportMapping,
} from '#/api/generated/engineering-worksheet-view';

import { browseEngineering, planGooseSource } from '#/api/core/engineering';

import { EngineeringValidationError } from './engineering-evidence';

type ReportDeclaration = Extract<BrowseDeclaration, { kind: 'report_control' }>;
export type SelectedReports = Map<string, ReportDeclaration>;
export interface Restored {
  worksheet: EngineeringWorksheetView;
  server: number;
  declarations: SelectedReports;
  plans: GooseSourcePlan[];
}

export function identity(report: ReportMapping) {
  return JSON.stringify([
    report.domain,
    report.logical_node,
    report.report_name,
  ]);
}
function mismatch() {
  return new EngineeringValidationError('page.commissioning.restoreFailure');
}

/** Re-read only the immutable local declaration pages for the selected RCB owners. */
async function reports(
  worksheet: EngineeringWorksheetView,
  limit: number,
  signal: AbortSignal,
): Promise<SelectedReports> {
  const { acquisition, asset_digest: digest } = worksheet;
  if (acquisition.protocol !== 'mms' || limit < 1) throw mismatch();
  const { mapping } = acquisition;
  const owners = new Map<string, Set<string>>();
  const found: SelectedReports = new Map();
  for (const report of mapping.reports) {
    const key = JSON.stringify([report.domain, report.logical_node]);
    const list = owners.get(key) ?? new Set<string>();
    if (list.has(report.report_name)) throw mismatch();
    list.add(report.report_name);
    owners.set(key, list);
  }
  for (const report of mapping.reports) {
    const names = owners.get(
      JSON.stringify([report.domain, report.logical_node]),
    );
    if (!names?.size) continue;
    const location = {
      kind: 'report_controls' as const,
      server: mapping.server,
      domain: report.domain,
      logical_node: report.logical_node,
    };
    let offset = 0;
    while (names.size > 0) {
      const page = await browseEngineering(
        digest,
        { location, limit, offset },
        signal,
      );
      if (
        page.offset !== offset ||
        page.digest !== digest ||
        page.nodes.length === 0 ||
        page.location.kind !== 'report_controls' ||
        page.location.server !== location.server ||
        page.location.domain !== location.domain ||
        page.location.logical_node !== location.logical_node
      )
        throw mismatch();
      for (const node of page.nodes) {
        if (!names.has(node.name)) continue;
        if (
          node.declaration.kind !== 'report_control' ||
          !node.declaration.data_set
        )
          throw mismatch();
        found.set(
          identity({ ...report, report_name: node.name }),
          node.declaration,
        );
        names.delete(node.name);
      }
      offset += page.nodes.length;
      if (offset >= page.total) break;
    }
    if (names.size > 0) throw mismatch();
  }
  return found;
}

/** One bounded request at a time. No live associations or subscriptions are opened. */
export async function restore(
  worksheet: EngineeringWorksheetView,
  limit: number,
  signal: AbortSignal,
): Promise<Restored> {
  const { acquisition } = worksheet;
  if (acquisition.protocol === 'mms') {
    return {
      worksheet,
      server: acquisition.mapping.server,
      declarations: await reports(worksheet, limit, signal),
      plans: [],
    };
  }
  const first = acquisition.mapping.sources[0];
  if (!first) throw mismatch();
  const plans: GooseSourcePlan[] = [];
  for (const row of acquisition.mapping.sources) {
    if (row.selection.declaration.digest !== worksheet.asset_digest)
      throw mismatch();
    const planned = await planGooseSource(row.selection, signal);
    if (
      planned.declaration.digest !== worksheet.asset_digest ||
      planned.observation.digest !== row.selection.observation.digest
    )
      throw mismatch();
    plans.push(planned);
  }
  return {
    worksheet,
    server: first.selection.declaration.server,
    declarations: new Map(),
    plans,
  };
}
