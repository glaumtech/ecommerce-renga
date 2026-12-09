import { ProductVariant, variantDetail, variantText, variantTitle } from './product.model';

describe('variant labels', () => {
  const v = (over: Partial<ProductVariant>): ProductVariant => ({ id: 1, label: '1 pc', price: 10, ...over });

  it('uses the name of a named piece size, without "1 pc"', () => {
    const size = v({ name: '100ml', unitType: 'PIECE' });
    expect(variantTitle(size)).toBe('100ml');
    expect(variantDetail(size)).toBeNull();
    expect(variantText(size)).toBe('100ml');
  });

  it('uses the quantity of an unnamed size', () => {
    const size = v({ label: '100 g', unitType: 'GRAM' });
    expect(variantTitle(size)).toBe('100 g');
    expect(variantDetail(size)).toBeNull();
    expect(variantText(size)).toBe('100 g');
  });

  it('keeps the quantity under a named weight or packet size', () => {
    const size = v({ name: '5-pack offer', label: '250g pkt', unitType: 'PACKET' });
    expect(variantTitle(size)).toBe('5-pack offer');
    expect(variantDetail(size)).toBe('250g pkt');
    expect(variantText(size)).toBe('5-pack offer · 250g pkt');
  });

  it('drops the quantity line when the name only repeats it', () => {
    for (const name of ['10g', '10 G', '10gm', '10 grams']) {
      const size = v({ name, label: '10 g', unitType: 'GRAM' });
      expect(variantTitle(size)).toBe(name);
      expect(variantDetail(size)).toBeNull();
      expect(variantText(size)).toBe(name);
    }
    expect(variantDetail(v({ name: '1kg', label: '1 kgs', unitType: 'KILOGRAM' }))).toBeNull();
    expect(variantDetail(v({ name: '10g', label: '100 g', unitType: 'GRAM' }))).toBe('100 g');
  });
});
