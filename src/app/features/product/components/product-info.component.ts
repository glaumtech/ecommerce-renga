import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Product, ProductVariant, variantDetail, variantTitle as sizeTitle } from '../../../core/models/product.model';
import { ProductPriceComponent } from '../../../shared/components/product-price/product-price.component';
import { AppCurrencyPipe } from '../../../shared/pipes/app-currency.pipe';
@Component({
  selector: 'app-product-info',
  imports: [ProductPriceComponent, AppCurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
      @if (product().brand) {
        <p class="text-sm font-semibold text-orange-600 uppercase tracking-wider mb-2">{{ product().brand }}</p>
      }
      <h1 class="text-2xl lg:text-3xl font-bold text-slate-900 mb-6 leading-tight">{{ product().name }}</h1>

      <div class="mb-4">
        <app-product-price [price]="price()" [mrp]="mrp()" [unit]="variantTitle()" size="lg" />
        <p class="text-sm text-slate-500 mt-1">Inclusive of all taxes</p>
      </div>

      @if (variants().length > 1) {
        <fieldset class="mb-6 border-0 p-0 m-0 min-w-0">
          <legend class="text-sm font-medium text-slate-700 mb-2">
            Size: <span class="font-semibold text-slate-900">{{ variantTitle() }}</span>
          </legend>
          <div class="flex flex-wrap gap-2" role="radiogroup">
            @for (v of variants(); track v.id) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="v.id === variant()?.id"
                [disabled]="v.inStock === false"
                (click)="variantChange.emit(v)"
                class="min-w-[5.5rem] px-4 py-2 rounded-lg border-2 text-left transition-colors"
                [class]="
                  v.inStock === false
                    ? 'border-dashed border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                    : v.id === variant()?.id
                      ? 'border-orange-600 bg-orange-50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                "
              >
                <span class="block text-sm font-semibold" [class.line-through]="v.inStock === false">{{ title(v) }}</span>
                @if (detail(v); as d) {
                  <span class="block text-xs" [class.text-slate-500]="v.inStock !== false">{{ d }}</span>
                }
                @if (v.inStock === false) {
                  <span class="block text-xs font-medium mt-0.5">Out of stock</span>
                } @else {
                  <span class="block text-xs font-medium text-slate-600 mt-0.5">{{ v.price | appCurrency }}</span>
                }
              </button>
            }
          </div>
        </fieldset>
      }

      @if (product().desc) {
        <p class="text-slate-600 text-sm leading-relaxed mb-6">{{ product().desc }}</p>
      }

      <div class="flex items-center gap-4 mb-6">
        <span class="text-sm font-medium text-slate-700">Quantity</span>
        <div class="flex items-center border border-slate-200 rounded-lg overflow-hidden">
          <button
            type="button"
            (click)="decrement.emit()"
            class="px-3 py-2 text-slate-600 hover:bg-slate-50 transition-colors"
            aria-label="Decrease quantity"
          >
            −
          </button>
          <span class="px-4 py-2 text-sm font-semibold text-slate-900 min-w-[3rem] text-center">{{ quantity() }}</span>
          <button
            type="button"
            (click)="increment.emit()"
            class="px-3 py-2 text-slate-600 hover:bg-slate-50 transition-colors"
            aria-label="Increase quantity"
          >
            +
          </button>
        </div>
        @if (inStock()) {
          <span class="text-sm text-green-600 font-medium">In stock</span>
        } @else {
          <span class="text-sm text-red-600 font-medium">Out of stock</span>
        }
      </div>

      <div class="flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          (click)="buyNow.emit()"
          [disabled]="!inStock()"
          class="flex-1 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-3 px-6 rounded-lg transition-colors"
        >
          Buy Now
        </button>
        <button
          type="button"
          (click)="addToCart.emit()"
          [disabled]="!inStock()"
          class="flex-1 border-2 border-orange-600 text-orange-600 hover:bg-orange-50 disabled:border-slate-300 disabled:text-slate-400 disabled:cursor-not-allowed font-semibold py-3 px-6 rounded-lg transition-colors"
        >
          Add to Cart
        </button>
      </div>
    </div>
  `,
})
export class ProductInfoComponent {
  readonly product = input.required<Product>();
  readonly quantity = input(1);
  readonly variant = input<ProductVariant | null>(null);
  readonly variantChange = output<ProductVariant>();

  readonly variants = computed(() => this.product().variants ?? []);
  readonly variantTitle = computed(() => {
    const v = this.variant();
    return v ? sizeTitle(v) : undefined;
  });
  readonly title = sizeTitle;
  readonly detail = variantDetail;
  readonly price = computed(() => this.variant()?.price ?? this.product().price);
  readonly mrp = computed(() => {
    const v = this.variant();
    return v ? v.mrp : this.product().mrp;
  });
  readonly increment = output<void>();
  readonly decrement = output<void>();
  readonly addToCart = output<void>();
  readonly buyNow = output<void>();

  inStock(): boolean {
    const v = this.variant();
    if (v && v.inStock != null) {
      return v.inStock;
    }
    const qty = this.product().qty;
    return qty == null || qty > 0;
  }
}
