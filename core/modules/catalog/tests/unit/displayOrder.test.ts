import { describe, expect, it } from '@jest/globals';
import {
  DisplayOrderError,
  parseDisplayOrder
} from '../../services/product/displayOrder.js';

// The Display order page posts the products in their new order (ADR-0017).
const A = '0b6f4c9e-1d2a-4f3b-9c8d-7e6f5a4b3c2d';
const B = '1c7a5d0f-2e3b-4a4c-8d9e-8f7a6b5c4d3e';

describe('parseDisplayOrder', () => {
  it('keeps the products in the order given', () => {
    expect(parseDisplayOrder([B, A])).toEqual([B, A]);
  });

  it('compares uuids without case', () => {
    expect(() => parseDisplayOrder([A, A.toUpperCase()])).toThrow(DisplayOrderError);
  });

  it('refuses an empty or missing list', () => {
    expect(() => parseDisplayOrder([])).toThrow(DisplayOrderError);
    expect(() => parseDisplayOrder(undefined)).toThrow(DisplayOrderError);
  });

  it('refuses anything that is not a uuid', () => {
    expect(() => parseDisplayOrder([A, 12])).toThrow(DisplayOrderError);
    expect(() => parseDisplayOrder(['not-a-uuid'])).toThrow(DisplayOrderError);
  });
});
