import { canUserCancelOrder } from './order.model';

describe('canUserCancelOrder', () => {
  it('allows a Pending order (and its old name, Processing)', () => {
    expect(canUserCancelOrder('Pending')).toBeTrue();
    expect(canUserCancelOrder('Processing')).toBeTrue();
  });

  it('blocks every status after Pending', () => {
    for (const status of ['Accepted', 'Shipped', 'Delivered', 'Paid', 'Cancelled']) {
      expect(canUserCancelOrder(status)).withContext(status).toBeFalse();
    }
  });
});
