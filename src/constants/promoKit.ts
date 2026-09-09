export type GenerationMode = 'default' | 'book-cover' | 'platform-preset';

export const PLATFORM_PRESETS = [
  { key: 'instagram-post-square', label: 'Instagram Post (Square)', width: 1080, height: 1080 },
  { key: 'instagram-post-portrait', label: 'Instagram Post (Portrait)', width: 1080, height: 1350 },
  { key: 'instagram-story-reel', label: 'Instagram Story/Reel', width: 1080, height: 1920 },
  { key: 'facebook-post', label: 'Facebook Post', width: 1200, height: 630 },
  { key: 'linkedin-post', label: 'LinkedIn Post', width: 1200, height: 627 },
  { key: 'tiktok', label: 'TikTok', width: 1080, height: 1920 },
  { key: 'youtube-thumbnail', label: 'YouTube Thumbnail', width: 1280, height: 720 },
  { key: 'amazon-ad-banner', label: 'Amazon Ad Banner', width: 970, height: 250 },
  { key: 'twitter-post', label: 'X/Twitter Post', width: 1600, height: 900 },
] as const;

export type PlatformPresetKey = (typeof PLATFORM_PRESETS)[number]['key'];

export const PROMO_TEMPLATES = [
  { key: 'instagram-post', label: 'Instagram Post', width: 1080, height: 1080 },
  { key: 'instagram-reel-cover', label: 'Instagram Reel Cover', width: 1080, height: 1920 },
  { key: 'amazon-ad-banner', label: 'Amazon Ad Banner', width: 970, height: 250 },
  { key: 'facebook-ad-banner', label: 'Facebook Ad Banner', width: 1200, height: 628 },
  { key: 'kindle-thumbnail', label: 'Kindle Thumbnail', width: 1600, height: 2560 },
  { key: 'bookbub-ad', label: 'BookBub Ad', width: 300, height: 250 },
] as const;

export type PromoTemplateKey = (typeof PROMO_TEMPLATES)[number]['key'];
