import type { Response } from 'express';
import { error } from '../../../../lib/log/logger.js';
import { buildUrl } from '../../../../lib/router/buildUrl.js';
import {
  CONFLICT,
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  NOT_FOUND,
  OK
} from '../../../../lib/util/httpStatus.js';
import { isAdminRegistrationOrderError } from './errors.js';

/** Runs an admin API handler and answers { data } or { error: { code, message, details } } */
export async function respond(response: Response, work: () => Promise<unknown>): Promise<void> {
  try {
    const data = await work();
    response.status(OK);
    response.json({ data });
  } catch (e) {
    if (isAdminRegistrationOrderError(e)) {
      const status =
        e.code === 'NOT_FOUND'
          ? NOT_FOUND
          : e.code === 'EMAIL_TAKEN' || e.code === 'DUPLICATE_REGISTRATION'
            ? CONFLICT
            : INVALID_PAYLOAD;
      response.status(status);
      response.json({ error: { status, code: e.code, message: e.message, details: e.details } });
      return;
    }
    error(e);
    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        message: e instanceof Error ? e.message : String(e)
      }
    });
  }
}

/** Adds the order page link (orderEditUrl) to a take-off plan's order */
export function withOrderEditUrl<T extends { order?: { uuid?: string } | null }>(plan: T): T {
  if (!plan?.order?.uuid) {
    return plan;
  }
  return { ...plan, order: { ...plan.order, editUrl: buildUrl('orderEdit', { id: plan.order.uuid }) } };
}

export function toId(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw === null || raw === '') return null;
  const id = parseInt(String(raw), 10);
  return Number.isNaN(id) ? null : id;
}

export function param(value: unknown): string {
  return String(Array.isArray(value) ? value[0] : value ?? '');
}
