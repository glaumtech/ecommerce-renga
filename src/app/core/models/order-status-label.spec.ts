import { orderStatusLabel } from './order.model';

describe('orderStatusLabel', () => {
  it('shows Pending as Ordered and Accepted as Processing', () => {
    expect(orderStatusLabel('Pending')).toBe('Ordered');
    expect(orderStatusLabel('Accepted')).toBe('Processing');
  });

  it('shows the old stored "Processing" (a Pending order) as Ordered', () => {
    expect(orderStatusLabel('Processing')).toBe('Ordered');
  });

  it('keeps the other statuses as they are', () => {
    for (const s of ['Shipped', 'Delivered', 'Paid', 'Cancelled']) {
      expect(orderStatusLabel(s)).toBe(s);
    }
  });
});
