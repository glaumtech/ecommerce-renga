import { Product } from './product.model';

export interface CartItem extends Product {
  quantity: number;
  /** Chosen variant (transaction unit); `price`/`mrp` are that variant's. */
  variantId?: number;
  variantLabel?: string;
  /** One cart line per product and variant. */
  lineKey?: string;
}

export function cartLineKey(productId: number, variantId?: number | null): string {
  return variantId != null ? `${productId}:${variantId}` : String(productId);
}
