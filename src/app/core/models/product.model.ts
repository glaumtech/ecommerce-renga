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
  /** GRAM, KILOGRAM, PACKET or PIECE. */
  unitType?: string;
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

/**
 * Main text for a size: its name when the shop gave one ("100ml", "Cup: 3"), else its quantity
 * ("100 g", "250g pkt", "1 pc").
 */
export function variantTitle(variant: ProductVariant): string {
  return variant.name || variant.label;
}

/**
 * Quantity shown under a named size, e.g. "250g pkt" under "5-pack offer". Null when it adds
 * nothing: unnamed sizes (the quantity is already the title) and pieces ("1 pc").
 */
export function variantDetail(variant: ProductVariant): string | null {
  if (!variant.name || variant.unitType === 'PIECE') {
    return null;
  }
  // A name that only repeats the quantity ("10g" for "10 g") adds nothing.
  return sameQuantity(variant.name, variant.label) ? null : variant.label;
}

/** "10g", "10 g", "10 gm" and "10 grams" are the same quantity; so are "1kg" and "1 kgs". */
function sameQuantity(a: string, b: string): boolean {
  const norm = (text: string) =>
    text
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/(\d)(grams?|gms?)$/, '$1g')
      .replace(/(\d)kgs$/, '$1kg');
  return norm(a) === norm(b);
}

/** Text for a cart or order line: "5-pack offer · 250g pkt", "100ml" or "100 g". */
export function variantText(variant: ProductVariant): string {
  const detail = variantDetail(variant);
  return detail ? `${variantTitle(variant)} · ${detail}` : variantTitle(variant);
}

export interface Category {
  id: number;
  name: string;
  description?: string;
  imageUrl?: string;
  subCategories?: Category[];
}

export const ALL_CATEGORY = 'All';
