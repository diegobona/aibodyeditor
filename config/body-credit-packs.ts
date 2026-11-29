import { getEnv } from './utils';

export const bodyCreditPriceEnvNames = {
  bodyStarter: 'STRIPE_PRICE_BODY_STARTER',
  bodyPro: 'STRIPE_PRICE_BODY_PRO',
  bodyUltimate: 'STRIPE_PRICE_BODY_ULTIMATE',
  bodyMini: 'STRIPE_PRICE_BODY_MINI',
} as const;

/** USD one-time packs shared by the UI, Stripe setup and fulfillment. */
export const bodyCreditPlans = {
  bodyStarter: {
    id: 'bodyStarter', provider: 'stripe', amount: 3.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 100,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyStarter) || ''; },
    i18n: {
      en: { name: 'Starter credit pack', description: '100 credits for 10 photo edits', duration: 'one-time', features: ['10 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '入门积分包', description: '100 积分，可编辑 10 张照片', duration: '一次性', features: ['10 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
  bodyPro: {
    id: 'bodyPro', provider: 'stripe', amount: 8.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 500, recommended: true,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyPro) || ''; },
    i18n: {
      en: { name: 'Pro credit pack', description: '500 credits for 50 photo edits', duration: 'one-time', features: ['50 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '专业积分包', description: '500 积分，可编辑 50 张照片', duration: '一次性', features: ['50 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
  bodyUltimate: {
    id: 'bodyUltimate', provider: 'stripe', amount: 18.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 2000,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyUltimate) || ''; },
    i18n: {
      en: { name: 'Ultimate credit pack', description: '2,000 credits for 200 photo edits', duration: 'one-time', features: ['200 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '大容量积分包', description: '2,000 积分，可编辑 200 张照片', duration: '一次性', features: ['200 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
  bodyMini: {
    id: 'bodyMini', provider: 'stripe', amount: 0.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 50,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyMini) || ''; },
    i18n: {
      en: { name: 'Mini credit pack', description: '50 credits for 5 photo edits', duration: 'one-time', features: ['5 photo edits', 'Credits never expire', 'One per account'] },
      'zh-CN': { name: '小额积分包', description: '50 积分，可编辑 5 张照片', duration: '一次性', features: ['5 次照片编辑', '积分永不过期', '每个账号限购一次'] },
    },
  },
} as const;
