import Stripe from 'stripe';
import { config } from '@config';

export function createStripeClient(): Stripe {
  return new Stripe(config.payment.providers.stripe.secretKey, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
  });
}
