import { Pipe, PipeTransform } from '@angular/core';
import { productThumbnailUrl, resolveProductImageUrl } from '../../core/utils/product-image.util';

/** `image | productImage` for the full image, `image | productImage: 400` for a smaller copy. */
@Pipe({
  name: 'productImage',
  standalone: true,
})
export class ProductImagePipe implements PipeTransform {
  transform(value?: string | null, width?: 200 | 400 | 600): string {
    return width ? productThumbnailUrl(value, width) : resolveProductImageUrl(value);
  }
}
