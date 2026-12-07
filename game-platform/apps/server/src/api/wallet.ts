import { requireMember } from '../lib/auth';
import { claimReward, rewardsView } from '../lib/rewards';
import { claimCheckin, walletView } from '../lib/wallet';
import { route } from './core';

export const walletRoutes = [
  route('GET', '/me/wallet', { auth: 'user' }, async (c) => walletView(c.env.DB, requireMember(c.user).id, c.now)),

  route('POST', '/me/checkin', { auth: 'user' }, async (c) => {
    const u = requireMember(c.user);
    const reward = await claimCheckin(c.env.DB, u.id, c.now);
    return { reward, ...(await walletView(c.env.DB, u.id, c.now)) };
  }),

  route('GET', '/me/rewards', { auth: 'user' }, async (c) => rewardsView(c.env.DB, requireMember(c.user).id, c.now)),

  route('POST', '/me/rewards/:code/claim', { auth: 'user' }, async (c) => {
    const u = requireMember(c.user);
    const reward = await claimReward(c.env.DB, u.id, c.params.code!, c.now);
    return { reward, ...(await rewardsView(c.env.DB, u.id, c.now)) };
  }),
];
