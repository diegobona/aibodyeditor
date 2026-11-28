import { getEnv } from './utils';

/** USD one-time packs shared by the UI, Stripe setup and fulfillment. */
export const bodyCreditPlans = {
  bodyStarter: {
    id: 'bodyStarter', provider: 'stripe', amount: 5, currency: 'USD',
    duration: { type: 'credits' }, credits: 100,
    get stripePriceId() { return getEnv('STRIPE_PRICE_BODY_STARTER') || ''; },
    i18n: {
      en: { name: 'Starter credit pack', description: '100 credits for 10 photo edits', duration: 'one-time', features: ['10 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '入门积分包', description: '100 积分，可编辑 10 张照片', duration: '一次性', features: ['10 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
  bodyPro: {
    id: 'bodyPro', provider: 'stripe', amount: 15, currency: 'USD',
    duration: { type: 'credits' }, credits: 400, recommended: true,
    get stripePriceId() { return getEnv('STRIPE_PRICE_BODY_PRO') || ''; },
    i18n: {
      en: { name: 'Pro credit pack', description: '400 credits for 40 photo edits', duration: 'one-time', features: ['40 photo edits', 'Credits never expire', 'No subscription'] },
      'zh-CN': { name: '专业积分包', description: '400 积分，可编辑 40 张照片', duration: '一次性', features: ['40 次照片编辑', '积分永不过期', '无需订阅'] },
    },
  },
} as const;
