import type { Request, Response } from 'express';
import { errorStatusOf } from '../../lib/apiHandler.js';
import { getBatchXml } from '../../services/fiscalAttest/batches.js';
import { requireFiscalData, writeAuditEntry } from '../../services/fiscalAuditLog.js';

// GET /api/fiscal-attests/batches/:uuid/xml  (admin, Fiscal data) - the exported XML again, logged (#250)
export default async (request: Request, response: Response) => {
  try {
    const actor = await requireFiscalData(request);
    const batchUuid = String(request.params.uuid);
    const { xml, fileName, incomeYear } = await getBatchXml(batchUuid);
    await writeAuditEntry(actor, { action: 'xml_download', details: { year: incomeYear, batchUuid } });
    response.setHeader('Content-Type', 'application/xml; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    response.status(200).send(xml);
  } catch (e) {
    const status = errorStatusOf(e, 404);
    response.status(status).json({ error: { status, message: e instanceof Error ? e.message : String(e) } });
  }
};
