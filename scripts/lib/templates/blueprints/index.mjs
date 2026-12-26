import { INSTAGRAM_POST, INSTAGRAM_STORY, YOUTUBE_THUMBNAIL } from './social.mjs';
import { BANNER_HEADER, QUOTE_CARD, PRODUCT_PROMO } from './social2.mjs';
import { PRESENTATION_SLIDE, FLYER_POSTER, BUSINESS_CARD, RESUME_CV } from './docs.mjs';
import { INVITATION_EVENT, INFOGRAPHIC } from './events.mjs';

/**
 * The 12 core Gleedwave template categories.
 * `legacy` maps onto the six historical Studio categories so older clients keep filtering.
 */
export const CATEGORY_SPECS = [
  {
    key: 'instagram-post',
    label: 'Instagram Post',
    legacy: 'Social',
    quota: 80,
    sizes: [[1080, 1080], [1080, 1350]],
    blueprints: INSTAGRAM_POST,
    tags: ['instagram', 'post', 'social media', 'square', 'feed'],
  },
  {
    key: 'story',
    label: 'Instagram/TikTok Story',
    legacy: 'Social',
    quota: 72,
    sizes: [[1080, 1920]],
    blueprints: INSTAGRAM_STORY,
    tags: ['instagram', 'tiktok', 'story', 'reel', 'vertical', 'social media'],
  },
  {
    key: 'youtube-thumbnail',
    label: 'YouTube Thumbnail',
    legacy: 'Thumbnails',
    quota: 64,
    sizes: [[1280, 720]],
    blueprints: YOUTUBE_THUMBNAIL,
    tags: ['youtube', 'thumbnail', 'video', 'cover', 'creator'],
  },
  {
    key: 'presentation',
    label: 'Presentation Slide',
    legacy: 'Decks',
    quota: 72,
    sizes: [[1920, 1080]],
    blueprints: PRESENTATION_SLIDE,
    tags: ['presentation', 'slide', 'deck', 'pitch', 'keynote'],
  },
  {
    key: 'flyer-poster',
    label: 'Flyer / Poster',
    legacy: 'Posters',
    quota: 64,
    sizes: [[1200, 1600], [1240, 1754]],
    blueprints: FLYER_POSTER,
    tags: ['flyer', 'poster', 'print', 'event', 'promotion'],
  },
  {
    key: 'business-card',
    label: 'Business Card',
    legacy: 'Cards',
    quota: 56,
    sizes: [[1050, 600]],
    blueprints: BUSINESS_CARD,
    tags: ['business card', 'contact', 'print', 'branding', 'networking'],
  },
  {
    key: 'resume-cv',
    label: 'Resume / CV',
    legacy: 'Cards',
    quota: 56,
    sizes: [[1275, 1650]],
    blueprints: RESUME_CV,
    tags: ['resume', 'cv', 'career', 'job', 'letter'],
  },
  {
    key: 'invitation',
    label: 'Invitation / Event Card',
    legacy: 'Cards',
    quota: 64,
    sizes: [[1050, 1470], [1080, 1080]],
    blueprints: INVITATION_EVENT,
    tags: ['invitation', 'event', 'party', 'wedding', 'save the date'],
  },
  {
    key: 'infographic',
    label: 'Infographic',
    legacy: 'Posters',
    quota: 64,
    sizes: [[1080, 2700]],
    blueprints: INFOGRAPHIC,
    tags: ['infographic', 'data', 'steps', 'timeline', 'report'],
  },
  {
    key: 'banner-header',
    label: 'Banner / Header',
    legacy: 'Social',
    quota: 56,
    sizes: [[1500, 500], [1584, 396], [1920, 600]],
    blueprints: BANNER_HEADER,
    tags: ['banner', 'header', 'cover', 'twitter', 'linkedin', 'website'],
  },
  {
    key: 'quote-card',
    label: 'Quote Card',
    legacy: 'Quotes',
    quota: 64,
    sizes: [[1080, 1080], [1080, 1350], [1600, 900]],
    blueprints: QUOTE_CARD,
    tags: ['quote', 'typography', 'inspiration', 'motivation', 'social media'],
  },
  {
    key: 'product-promo',
    label: 'Product Promo',
    legacy: 'Social',
    quota: 64,
    sizes: [[1080, 1080], [1080, 1350], [1080, 1920]],
    blueprints: PRODUCT_PROMO,
    tags: ['product', 'promo', 'sale', 'ecommerce', 'offer', 'launch'],
  },
];

export const CATEGORY_LABELS = CATEGORY_SPECS.map((c) => c.label);
