export interface ProductMedia {
  id: number;
  url: string;
  mediaType: 'image' | 'video';
  primary?: boolean;
  sortOrder?: number;
}

/** One way to buy a product (a transaction unit in TrueUp), e.g. 100 g or 50 g. */
export interface ProductVariant {
  id: number;
  /** Quantity text, e.g. "100 g", "1 kg", "250g pkt". */
  label: string;
  /** Optional name the shop gave the unit, e.g. "5-pack offer". */
  name?: string;
  price: number;
  mrp?: number;
  /** False when the stock left is less than one of this size. Missing = not reported (treat as in stock). */
  inStock?: boolean;
  /** How many of this size the stock covers. */
  maxQuantity?: number;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  price: number;
  mrp?: number;
  category: string;
  mainCategory?: string;
  rating: number;
  reviews: number;
  image: string;
  media?: ProductMedia[];
  desc: string;
  brand?: string;
  qty?: number;
  seoTitle?: string;
  seoDescription?: string;
  seoRobots?: string;
  ogImage?: string;
  canonicalUrl?: string;
  googleProductCategory?: string;
  gtin?: string;
  itemCondition?: string;
  /** Variants to choose from; `price`/`mrp` above are the first variant's. Empty = sold one way only. */
  variants?: ProductVariant[];
}

/** The size the shop page shows and a quick add uses: the first in stock, else the first. */
export function defaultVariant(product: Pick<Product, 'variants'>): ProductVariant | null {
  const variants = product.variants ?? [];
  return variants.find((v) => v.inStock !== false) ?? variants[0] ?? null;
}

/** Variant text for a button or cart line: "5-pack offer · 250g pkt" or just "100 g". */
export function variantText(variant: ProductVariant): string {
  return variant.name ? `${variant.name} · ${variant.label}` : variant.label;
}

export interface Category {
  id: number;
  name: string;
  description?: string;
  imageUrl?: string;
  subCategories?: Category[];
}

export const ALL_CATEGORY = 'All';
