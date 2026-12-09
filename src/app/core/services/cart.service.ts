import { Injectable, computed, effect, inject, Injector, runInInjectionContext, signal } from '@angular/core';
import { Product, ProductVariant, variantText } from '../models/product.model';
import { CartItem, cartLineKey } from '../models/cart.model';
import { resolveProductImageUrl } from '../utils/product-image.util';
import { getLocalItem, isBrowserPlatform, setLocalItem } from '../utils/browser-storage.util';
import { BASE_SHIPPING_FEE } from '../utils/shipping-fee.util';

const CART_STORAGE_KEY = 'ananda_cart';

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly cart = signal<CartItem[]>(this.readFromStorage());

  readonly items = this.cart.asReadonly();
  readonly cartTotal = computed(() =>
    this.cart().reduce((sum, item) => sum + item.price * item.quantity, 0)
  );
  readonly cartCount = computed(() =>
    this.cart().reduce((sum, item) => sum + item.quantity, 0)
  );
  readonly shippingFee = BASE_SHIPPING_FEE;
  readonly orderTotal = computed(() => this.cartTotal() + BASE_SHIPPING_FEE);

  private readonly injector = inject(Injector);

  constructor() {
    runInInjectionContext(this.injector, () => {
      effect(() => {
        if (isBrowserPlatform()) {
          setLocalItem(CART_STORAGE_KEY, JSON.stringify(this.cart()));
        }
      });
    });
  }

  /**
   * Adds a product. A product with variants is added as the given variant, or its first variant
   * (the one the shop and search pages show); each variant is its own cart line.
   */
  addToCart(product: Product, quantity = 1, variant?: ProductVariant | null): void {
    const qty = Math.max(1, quantity);
    const chosen = variant ?? product.variants?.[0] ?? null;
    const key = cartLineKey(product.id, chosen?.id);
    this.cart.update((prev) => {
      const existing = prev.find((item) => lineKeyOf(item) === key);
      if (existing) {
        return prev.map((item) =>
          lineKeyOf(item) === key ? { ...item, quantity: item.quantity + qty } : item
        );
      }
      const line: CartItem = {
        ...product,
        image: resolveProductImageUrl(product.image),
        quantity: qty,
        lineKey: key,
      };
      if (chosen) {
        line.variantId = chosen.id;
        line.variantLabel = variantText(chosen);
        line.price = chosen.price;
        line.mrp = chosen.mrp;
      }
      return [...prev, line];
    });
  }

  /** `key` is the cart line's {@link CartItem.lineKey} (or a product id for a line without variant). */
  updateQuantity(key: string | number, delta: number): void {
    const target = String(key);
    this.cart.update((prev) =>
      prev.map((item) => {
        if (lineKeyOf(item) !== target) {
          return item;
        }
        return { ...item, quantity: Math.max(1, item.quantity + delta) };
      })
    );
  }

  removeFromCart(key: string | number): void {
    const target = String(key);
    this.cart.update((prev) => prev.filter((item) => lineKeyOf(item) !== target));
  }

  clear(): void {
    this.cart.set([]);
  }

  getCheckoutItems(): { productId: number; quantity: number; variantId?: number }[] {
    return this.cart().map((item) =>
      item.variantId != null
        ? { productId: item.id, quantity: item.quantity, variantId: item.variantId }
        : { productId: item.id, quantity: item.quantity }
    );
  }

  private readFromStorage(): CartItem[] {
    try {
      const raw = getLocalItem(CART_STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const items = JSON.parse(raw) as CartItem[];
      return items.map((item) => ({
        ...item,
        image: resolveProductImageUrl(item.image),
        lineKey: lineKeyOf(item),
      }));
    } catch {
      return [];
    }
  }
}

export function lineKeyOf(item: CartItem): string {
  return item.lineKey ?? cartLineKey(item.id, item.variantId);
}
