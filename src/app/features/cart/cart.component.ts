import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService, lineKeyOf } from '../../core/services/cart.service';
import { SeoService } from '../../core/services/seo.service';
import { OrderSummaryComponent } from '../../shared/components/order-summary/order-summary.component';
import { AppCurrencyPipe } from '../../shared/pipes/app-currency.pipe';
import { ProductImagePipe } from '../../shared/pipes/product-image.pipe';

@Component({
  selector: 'app-cart',
  imports: [AppCurrencyPipe, ProductImagePipe, RouterLink, OrderSummaryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cart.component.html',
})
export class CartComponent implements OnInit {
  private readonly seoService = inject(SeoService);
  readonly cartService = inject(CartService);
  readonly lineKey = lineKeyOf;

  ngOnInit(): void {
    this.seoService.applyNoIndex('Shopping Cart');
  }
}
