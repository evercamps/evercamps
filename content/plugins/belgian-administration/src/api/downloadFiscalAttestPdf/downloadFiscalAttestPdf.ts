import type { Request, Response } from 'express';
import { errorStatusOf, requireYear } from '../../lib/apiHandler.js';
import { getFiche, listFiches } from '../../services/fiscalAttest/batches.js';
import type { FicheData } from '../../services/fiscalAttest/fiches.js';
import { renderFichesPdf } from '../../services/fiscalAttest/pdf.js';
import { assertYearOpen } from '../../services/fiscalAttest/yearGuard.js';
import { type AuditEntry, requireFiscalData, writeAuditEntry } from '../../services/fiscalAuditLog.js';

// GET /api/fiscal-attests/pdf?uuid=...     one attest                    (admin, Fiscal data)
// GET /api/fiscal-attests/pdf?year=2026    all current attests of a year (admin, Fiscal data)
// The PDFs hold full national numbers: every download is logged (#250).
// Not for a closed year (#251).
export default async (request: Request, response: Response) => {
  try {
    const actor = await requireFiscalData(request);
    let fileName: string;
    let fiches: FicheData[];
    let entry: AuditEntry;
    if (request.query.uuid) {
      const fiche = await getFiche(String(request.query.uuid));
      if (!fiche || fiche.status === 'cancelled') {
        throw new Error('Attest not found');
      }
      assertYearOpen(fiche.data.incomeYear);
      fiches = [fiche.data];
      fileName = `fiscaal-attest-${fiche.data.incomeYear}-${fiche.sequenceNumber}.pdf`;
      entry = {
        action: 'pdf_download',
        participantId: fiche.participantId,
        customerId: fiche.customerId,
        details: { year: fiche.data.incomeYear, sequenceNumber: fiche.sequenceNumber }
      };
    } else {
      const year = requireYear(request.query.year);
      assertYearOpen(year);
      fiches = (await listFiches(year)).filter((f) => f.status === 'final').map((f) => f.data);
      fileName = `fiscale-attesten-${year}.pdf`;
      entry = { action: 'pdf_download', details: { year, attestCount: fiches.length } };
    }
    const pdf = await renderFichesPdf(fiches);
    await writeAuditEntry(actor, entry);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    response.status(200).send(pdf);
  } catch (e) {
    const status = errorStatusOf(e, 400);
    response.status(status).json({ error: { status, message: e instanceof Error ? e.message : String(e) } });
  }
};
