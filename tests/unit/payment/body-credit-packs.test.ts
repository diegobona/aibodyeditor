import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodyCreditPlans, bodyCreditPriceEnvNames } from '../../../config/body-credit-packs';
import { BODY_EDIT_CREDIT_COST, BODY_EDIT_WELCOME_CREDITS, creditsConfig, resolveFixedConsumption } from '../../../config/credits';
import { paymentConfig } from '../../../config/payment';

afterEach(() => vi.unstubAllEnvs());

describe('body credit pack configuration', () => {
  it('uses the revised four one-time packs while retaining Pro recommendation and welcome credits', () => {
    expect(Object.values(bodyCreditPlans).map(plan => [plan.id, plan.amount, plan.credits])).toEqual([
      ['bodyStarter', 3.99, 100], ['bodyPro', 8.99, 500], ['bodyUltimate', 18.99, 2000], ['bodyMini', 0.99, 50],
    ]);
    expect(Object.values(bodyCreditPlans).filter(plan => 'recommended' in plan && plan.recommended).map(plan => plan.id)).toEqual(['bodyPro']);
    expect(bodyCreditPlans.bodyMini).toMatchObject({ provider: 'stripe', currency: 'USD', duration: { type: 'credits' } });
    expect(BODY_EDIT_CREDIT_COST).toBe(10);
    expect(BODY_EDIT_WELCOME_CREDITS).toBe(20);
    expect(creditsConfig.publicOffer.freeTrialEdits).toBe(2);
    expect(bodyCreditPlans.bodyMini.credits / BODY_EDIT_CREDIT_COST).toBe(5);
    expect(resolveFixedConsumption(creditsConfig.fixedConsumption.aiImage, 'gpt-image-2.5')).toBe(10);
    expect(resolveFixedConsumption(creditsConfig.fixedConsumption.aiImage, 'nano-banana-2-4k')).toBe(10);
    expect(resolveFixedConsumption(creditsConfig.fixedConsumption.aiImage, 'nano-banana-2')).toBe(10);
    expect(resolveFixedConsumption(creditsConfig.fixedConsumption.aiImage, 'gpt-image-2.5-1k')).toBe(10);
    expect(bodyCreditPlans.bodyMini.i18n.en.features).toContain('Credits never expire');
    expect(bodyCreditPlans.bodyMini.i18n['zh-CN'].features).toContain('积分永不过期');
  });

  it('shares the small pack through the payment plans and checkout whitelist', () => {
    expect(paymentConfig.plans.bodyMini).toBe(bodyCreditPlans.bodyMini);
    expect(creditsConfig.publicOffer.packs.map(pack => [pack.key, pack.planId])).toEqual([
      ['starter', 'bodyStarter'], ['pro', 'bodyPro'], ['ultimate', 'bodyUltimate'], ['mini', 'bodyMini'],
    ]);
    expect(bodyCreditPriceEnvNames.bodyMini).toBe('STRIPE_PRICE_BODY_MINI');
  });

  it('leaves the mini Price ID unconfigured until supplied by its own environment variable', () => {
    vi.stubEnv('STRIPE_PRICE_BODY_MINI', undefined);
    vi.stubEnv('STRIPE_PRICE_BODY_STARTER', 'price_fixture_starter');
    expect(bodyCreditPlans.bodyMini.stripePriceId).toBe('');
    vi.stubEnv('STRIPE_PRICE_BODY_MINI', 'price_fixture_mini');
    expect(bodyCreditPlans.bodyMini.stripePriceId).toBe('price_fixture_mini');
    expect(bodyCreditPlans.bodyStarter.stripePriceId).toBe('price_fixture_starter');
  });
});
