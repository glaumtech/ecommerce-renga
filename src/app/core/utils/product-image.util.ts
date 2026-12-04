import { environment } from '../../../environments/environment';

/** Matches StorefrontService placeholder when a product has no image. */
export const PRODUCT_PLACEHOLDER_IMAGE =
  'https://images.unsplash.com/photo-1608518902048-b4b6baad3023?auto=format&fit=crop&q=80&w=400&h=300';

/**
 * Resolves product image URLs from the storefront API (`StoreProductDto.image`).
 * Supports full URLs from the backend and relative `/api/item/image/{filename}` paths.
 */
export function resolveProductImageUrl(image?: string | null): string {
  if (!image?.trim()) {
    return PRODUCT_PLACEHOLDER_IMAGE;
  }

  let url = image.trim();

  // Legacy path from older storefront responses
  if (url.includes('/items/image/')) {
    url = url.replace('/items/image/', '/api/item/image/');
  }

  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }

  return `${environment.apiUrl}${url.startsWith('/') ? url : `/${url}`}`;
}

const ITEM_IMAGE_PATH = '/api/item/image/';
const VIDEO_EXTENSION = /\.(mp4|mov|webm)$/i;

/**
 * URL of a smaller copy of a product image for grids and lists. The backend makes and caches a
 * JPEG of that width (allowed: 200, 400, 600) for `/api/item/image/...`; other URLs are unchanged.
 */
export function productThumbnailUrl(image: string | null | undefined, width: 200 | 400 | 600): string {
  const url = resolveProductImageUrl(image);
  const path = url.split('?')[0];
  if (!path.includes(ITEM_IMAGE_PATH) || VIDEO_EXTENSION.test(path)) {
    return url;
  }
  return `${url}${url.includes('?') ? '&' : '?'}w=${width}`;
}

/** `srcset` for a product image in a grid card: 400px and 600px wide copies. */
export function productThumbnailSrcset(image: string | null | undefined): string | null {
  const small = productThumbnailUrl(image, 400);
  if (small === resolveProductImageUrl(image)) {
    return null;
  }
  return `${small} 400w, ${productThumbnailUrl(image, 600)} 600w`;
}
