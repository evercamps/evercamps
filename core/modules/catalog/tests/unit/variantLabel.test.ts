import { describe, expect, it } from '@jest/globals';
import { productAndVariant, variantLabel } from '../../services/product/variantLabel.js';

// A variant is named by its options (GLOSSARY "Variant", ADR-0013).
describe('variantLabel', () => {
  it('joins the option texts with an en dash', () => {
    expect(variantLabel(['Week 1', 'zomer 2027'])).toBe('Week 1 – zomer 2027');
  });

  it('gives a single option as is', () => {
    expect(variantLabel(['Week 1 zomer 2027'])).toBe('Week 1 zomer 2027');
  });

  it('gives no name to a variant without options', () => {
    expect(variantLabel([])).toBeNull();
    expect(variantLabel([null, ''])).toBeNull();
  });
});

describe('productAndVariant', () => {
  it('separates the product and the variant with a colon', () => {
    expect(productAndVariant('Zomerkamp', 'Week 1 – zomer 2027')).toBe('Zomerkamp: Week 1 – zomer 2027');
  });

  it('gives the product name alone for a variant without a name', () => {
    expect(productAndVariant('Zomerkamp', null)).toBe('Zomerkamp');
  });
});
