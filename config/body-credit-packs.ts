import { getEnv } from './utils';

export const bodyCreditPriceEnvNames = {
  bodyStarter: 'STRIPE_PRICE_BODY_STARTER',
  bodyPro: 'STRIPE_PRICE_BODY_PRO',
  bodyUltimate: 'STRIPE_PRICE_BODY_ULTIMATE',
} as const;

/** USD one-time packs shared by the UI, Stripe setup and fulfillment. */
export const bodyCreditPlans = {
  bodyStarter: {
    id: 'bodyStarter', provider: 'stripe', amount: 4.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 200,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyStarter) || ''; },
    i18n: {
      en: { name: 'Starter credit pack', description: '200 credits for 20 photo edits', duration: 'one-time', features: ['20 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '入门积分包', description: '200 积分，可编辑 20 张照片', duration: '一次性', features: ['20 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
  bodyPro: {
    id: 'bodyPro', provider: 'stripe', amount: 9.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 1000, recommended: true,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyPro) || ''; },
    i18n: {
      en: { name: 'Pro credit pack', description: '1,000 credits for 100 photo edits', duration: 'one-time', features: ['100 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '专业积分包', description: '1,000 积分，可编辑 100 张照片', duration: '一次性', features: ['100 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
  bodyUltimate: {
    id: 'bodyUltimate', provider: 'stripe', amount: 29.99, currency: 'USD',
    duration: { type: 'credits' }, credits: 4000,
    get stripePriceId() { return getEnv(bodyCreditPriceEnvNames.bodyUltimate) || ''; },
    i18n: {
      en: { name: 'Ultimate credit pack', description: '4,000 credits for 400 photo edits', duration: 'one-time', features: ['400 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '大容量积分包', description: '4,000 积分，可编辑 400 张照片', duration: '一次性', features: ['400 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
} as const;
