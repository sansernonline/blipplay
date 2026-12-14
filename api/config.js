// Public settings & server capability flags the browser may read (never exposes secret keys).
import { getFoundingRemaining } from '../src/lib/store.js';
import { APP_PHASE, PHONE_ENABLED } from '../src/lib/phase.js';

export const FREE_DAILY_SEARCHES = 10;
export const PRO_DAILY_SEARCHES = 100;

export default function handler(_req, res) {
  const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.status(200).json({
    appName: 'BlipPlay',
    version: '2.1.0-phase1',
    phase: APP_PHASE,
    phoneEnabled: PHONE_ENABLED,
    termsVersion: '1.0',
    enforceSearchQuota: process.env.ENFORCE_SEARCH_QUOTA === '1',
    googleClientId,
    hasGoogleClientId: Boolean(googleClientId),
    hasYoutubeKey: Boolean((process.env.YOUTUBE_API_KEY || '').trim()),
    hasBraveKey: Boolean((process.env.BRAVE_SEARCH_API_KEY || '').trim()),
    foundingRemaining: getFoundingRemaining(),
    limits: {
      freeDailySearches: FREE_DAILY_SEARCHES,
      proDailySearches: PRO_DAILY_SEARCHES
    }
  });
}
