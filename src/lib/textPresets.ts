/**
 * Shared 100+ Styled Font-Combination Text Presets for Gleedwave Studio Editors
 * (/design, /photo, /cut, /stage, /board — intentionally excluded from /audio & /design home).
 */

export type TextPresetCategory =
  | 'Creator & Video'
  | 'Fun/Stickers & Vibes'
  | 'Business/Editorial'
  | 'Urgency/Sales'
  | 'Food & Drinks'
  | 'Events/Music'
  | 'Family/Lifestyle/Aesthetic';

export const TEXT_PRESET_CATEGORIES: readonly TextPresetCategory[] = [
  'Creator & Video',
  'Fun/Stickers & Vibes',
  'Business/Editorial',
  'Urgency/Sales',
  'Food & Drinks',
  'Events/Music',
  'Family/Lifestyle/Aesthetic',
] as const;

export interface TextStylePreset {
  id: string;
  name: string;
  category: TextPresetCategory;
  title: string;
  subtitle?: string;
  fontFamily: string;
  subtitleFontFamily?: string;
  fontWeight: number;
  fontSize: number;
  letterSpacing: number;
  textTransform?: 'uppercase' | 'lowercase' | 'none';
  italic?: boolean;
  color: string;
  subtitleColor?: string;
  previewBg: string;
  accentColor: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowCss?: string;
  pillBg?: boolean;
  pillColor?: string;
  rotation?: number;
  tags: string[];
}

type PresetSeed = [
  id: string,
  name: string,
  title: string,
  subtitle: string | undefined,
  fontFamily: string,
  subtitleFontFamily: string,
  fontWeight: number,
  fontSize: number,
  letterSpacing: number,
  color: string,
  subtitleColor: string,
  previewBg: string,
  accentColor: string,
  extras?: Partial<
    Pick<
      TextStylePreset,
      'textTransform' | 'italic' | 'strokeColor' | 'strokeWidth' | 'shadowCss' | 'pillBg' | 'pillColor' | 'rotation' | 'tags'
    >
  >,
];

const F_IMPACT = '"Bebas Neue", Impact, sans-serif';
const F_SPACE = '"Space Grotesk", "Inter", sans-serif';
const F_PLAYFAIR = '"Playfair Display", Georgia, serif';
const F_INTER = '"Inter", system-ui, sans-serif';
const F_MONO = '"JetBrains Mono", monospace';
const F_SCRIPT = '"Playfair Display", "Georgia", cursive';

function buildCategory(
  category: TextPresetCategory,
  seeds: PresetSeed[],
): TextStylePreset[] {
  return seeds.map(
    ([
      id,
      name,
      title,
      subtitle,
      fontFamily,
      subtitleFontFamily,
      fontWeight,
      fontSize,
      letterSpacing,
      color,
      subtitleColor,
      previewBg,
      accentColor,
      extras,
    ]) => ({
      id,
      name,
      category,
      title,
      subtitle,
      fontFamily,
      subtitleFontFamily,
      fontWeight,
      fontSize,
      letterSpacing,
      color,
      subtitleColor,
      previewBg,
      accentColor,
      textTransform: extras?.textTransform ?? 'none',
      italic: extras?.italic ?? false,
      strokeColor: extras?.strokeColor,
      strokeWidth: extras?.strokeWidth,
      shadowCss: extras?.shadowCss,
      pillBg: extras?.pillBg ?? false,
      pillColor: extras?.pillColor,
      rotation: extras?.rotation ?? 0,
      tags: extras?.tags ?? [category.toLowerCase(), name.toLowerCase()],
    }),
  );
}

const CREATOR_VIDEO_SEEDS: PresetSeed[] = [
  ['cv-viral-hook', 'Viral Hook', 'WAIT FOR IT', 'WATCH TIL THE END', F_IMPACT, F_INTER, 800, 56, 2, '#fde047', '#ffffff', 'linear-gradient(135deg,#0f172a,#1e293b)', '#fde047', { textTransform: 'uppercase', strokeColor: '#020617', strokeWidth: 3, shadowCss: '0 4px 0 #020617' }],
  ['cv-yt-thumb', 'Thumb Punch', 'I TRIED THIS', '24 HOURS CHALLENGE', F_IMPACT, F_SPACE, 900, 58, 1.5, '#ffffff', '#ef4444', 'linear-gradient(135deg,#dc2626,#7f1d1d)', '#fef08a', { textTransform: 'uppercase', strokeColor: '#0f172a', strokeWidth: 3, rotation: -3 }],
  ['cv-pov-caption', 'POV Caption', 'POV: YOU SHIPPED', 'AT 2:00 AM', F_SPACE, F_INTER, 800, 40, -0.5, '#ffffff', '#cbd5e1', 'linear-gradient(135deg,#1e1b4b,#312e81)', '#38bdf8', { pillBg: true, pillColor: 'rgba(15,23,42,0.88)' }],
  ['cv-subscribe-badge', 'Subscribe Pill', 'SUBSCRIBE', 'NEW EPISODE WEEKLY', F_SPACE, F_INTER, 800, 38, 1.5, '#ffffff', '#fee2e2', 'linear-gradient(135deg,#ef4444,#b91c1c)', '#ffffff', { textTransform: 'uppercase', pillBg: true, pillColor: '#dc2626' }],
  ['cv-breaking-news', 'Breaking Banner', 'BREAKING', 'LIVE STUDIO UPDATE', F_IMPACT, F_MONO, 800, 52, 2.5, '#ffffff', '#fca5a5', 'linear-gradient(135deg,#991b1b,#450a0a)', '#ef4444', { textTransform: 'uppercase', pillBg: true, pillColor: '#b91c1c' }],
  ['cv-vlog-day', 'Vlog Stamp', 'DAY 04', 'TOKYO DIARIES', F_PLAYFAIR, F_MONO, 700, 44, 0.5, '#f8fafc', '#94a3b8', 'linear-gradient(135deg,#0f172a,#334155)', '#38bdf8', { italic: true }],
  ['cv-podcast-ep', 'Podcast Ep', 'EPISODE 42', 'CREATIVE FUTURES', F_SPACE, F_MONO, 800, 42, 1, '#38bdf8', '#e2e8f0', 'linear-gradient(135deg,#090d16,#172554)', '#38bdf8', { textTransform: 'uppercase' }],
  ['cv-lower-third', 'Creator Lower 3rd', 'ALEX RIVERA', 'FILM DIRECTOR', F_SPACE, F_INTER, 800, 34, 0.5, '#ffffff', '#38bdf8', 'linear-gradient(135deg,#0f172a,#1e293b)', '#38bdf8', { pillBg: true, pillColor: 'rgba(15,23,42,0.9)' }],
  ['cv-tech-review', 'Tech Review', 'WORTH IT?', 'HONEST 30-DAY REVIEW', F_IMPACT, F_SPACE, 800, 54, 1.5, '#34d399', '#f8fafc', 'linear-gradient(135deg,#064e3b,#022c22)', '#34d399', { textTransform: 'uppercase', shadowCss: '0 3px 12px rgba(52,211,153,0.45)' }],
  ['cv-tutorial-step', 'Step Counter', 'STEP 01', 'SETUP YOUR SCENE', F_MONO, F_SPACE, 800, 40, 1.5, '#60a5fa', '#ffffff', 'linear-gradient(135deg,#172554,#0f172a)', '#60a5fa', { textTransform: 'uppercase' }],
  ['cv-reaction-pop', 'Reaction Pop', 'NO WAY!!', 'UNBELIEVABLE MOMENT', F_IMPACT, F_SPACE, 900, 56, 2, '#fb923c', '#ffffff', 'linear-gradient(135deg,#431407,#7c2d12)', '#fb923c', { strokeColor: '#000000', strokeWidth: 3, rotation: -4 }],
  ['cv-cinema-credits', 'Cinema Credits', 'A FILM BY', 'GLEEDWAVE STUDIOS', F_PLAYFAIR, F_INTER, 600, 36, 4, '#f8fafc', '#94a3b8', 'linear-gradient(135deg,#020617,#111827)', '#e2e8f0', { textTransform: 'uppercase' }],
  ['cv-live-stream', 'Live Stream', '● LIVE NOW', 'Q&A + STUDIO TOUR', F_SPACE, F_MONO, 800, 36, 1.2, '#ffffff', '#fecaca', 'linear-gradient(135deg,#be123c,#881337)', '#fb7185', { pillBg: true, pillColor: '#e11d48', textTransform: 'uppercase' }],
  ['cv-reel-subtitle', 'Reel Bold Sub', 'GAME CHANGER', 'TRY THIS TRICK', F_SPACE, F_INTER, 900, 44, -0.5, '#fef08a', '#ffffff', 'linear-gradient(135deg,#1e293b,#0f172a)', '#facc15', { strokeColor: '#0f172a', strokeWidth: 2 }],
  ['cv-outro-cta', 'Outro CTA', 'NEXT VIDEO →', 'TAP TO WATCH', F_SPACE, F_MONO, 800, 40, 1, '#ffffff', '#7dd3fc', 'linear-gradient(135deg,#0284c7,#1d4ed8)', '#bae6fd', { textTransform: 'uppercase' }],
];

const FUN_VIBES_SEEDS: PresetSeed[] = [
  ['fv-retro-80s', '80s Neon', 'SYNTHWAVE', 'NIGHT DRIVE 1986', F_IMPACT, F_MONO, 800, 54, 3, '#f472b6', '#38bdf8', 'linear-gradient(135deg,#1e1b4b,#581c87)', '#f472b6', { shadowCss: '0 0 14px rgba(244,114,182,0.85)', textTransform: 'uppercase' }],
  ['fv-y2k-chrome', 'Y2K Cyber', 'CYBER POP', 'FUTURE ARCHIVE', F_SPACE, F_MONO, 900, 46, 2, '#e2e8f0', '#a78bfa', 'linear-gradient(135deg,#312e81,#0f172a)', '#c084fc', { italic: true, shadowCss: '0 3px 0 #4f46e5', textTransform: 'uppercase' }],
  ['fv-comic-pow', 'Comic Pop', 'BOOM!', 'SUPER EDITION', F_IMPACT, F_SPACE, 900, 60, 2, '#facc15', '#ffffff', 'linear-gradient(135deg,#2563eb,#1d4ed8)', '#facc15', { strokeColor: '#0f172a', strokeWidth: 3, rotation: -6, shadowCss: '4px 4px 0 #0f172a' }],
  ['fv-groovy-70s', 'Groovy 70s', 'GOOD VIBES', 'STAY GOLDEN', F_PLAYFAIR, F_SPACE, 800, 46, -0.5, '#fef08a', '#fed7aa', 'linear-gradient(135deg,#ea580c,#c2410c)', '#fde047', { italic: true, shadowCss: '3px 3px 0 #7c2d12' }],
  ['fv-sticker-cute', 'Kawaii Sticker', 'SO CUTE!', 'DAILY MOOD', F_SPACE, F_INTER, 800, 44, 0.5, '#ec4899', '#be185d', 'linear-gradient(135deg,#fce7f3,#fbcfe8)', '#ec4899', { strokeColor: '#ffffff', strokeWidth: 3, pillBg: true, pillColor: '#ffffff', rotation: -3 }],
  ['fv-acid-lime', 'Acid Lime', 'LOUD & BOLD', 'NO LIMITS', F_IMPACT, F_MONO, 900, 54, 2, '#bef264', '#f8fafc', 'linear-gradient(135deg,#09090b,#18181b)', '#a3e635', { textTransform: 'uppercase' }],
  ['fv-pixel-arcade', 'Arcade High Score', 'LEVEL UP', 'PLAYER ONE READY', F_MONO, F_MONO, 800, 38, 2, '#22d3ee', '#f472b6', 'linear-gradient(135deg,#0f172a,#3b0764)', '#22d3ee', { textTransform: 'uppercase', shadowCss: '0 0 10px rgba(34,211,238,0.7)' }],
  ['fv-lofi-chill', 'Lo-Fi Chill', 'chill beats', 'study · relax', F_PLAYFAIR, F_MONO, 600, 44, 0.5, '#fde68a', '#cbd5e1', 'linear-gradient(135deg,#1e1b4b,#334155)', '#fde68a', { italic: true }],
  ['fv-skate-tape', 'Skate Zine', 'DO NOT CROSS', 'STREET ISSUE 09', F_IMPACT, F_MONO, 900, 46, 2.5, '#0f172a', '#0f172a', 'linear-gradient(135deg,#facc15,#eab308)', '#0f172a', { pillBg: true, pillColor: '#fde047', rotation: -2, textTransform: 'uppercase' }],
  ['fv-cosmic-dream', 'Cosmic Dream', 'STARGAZER', 'CELESTIAL CLUB', F_PLAYFAIR, F_SPACE, 700, 44, 2, '#e0e7ff', '#93c5fd', 'linear-gradient(135deg,#0f172a,#312e81)', '#818cf8', { shadowCss: '0 0 14px rgba(129,140,248,0.8)', textTransform: 'uppercase' }],
  ['fv-bubble-pop', 'Bubble Pop', 'HELLO!', 'HAVE A GREAT DAY', F_SPACE, F_INTER, 900, 48, 0, '#ffffff', '#e0f2fe', 'linear-gradient(135deg,#06b6d4,#3b82f6)', '#ffffff', { shadowCss: '0 4px 0 #1d4ed8', rotation: 2 }],
  ['fv-peach-soda', 'Peach Soda', 'SWEET LIFE', 'SUMMER CLUB', F_PLAYFAIR, F_SPACE, 800, 46, 0, '#fff7ed', '#ffedd5', 'linear-gradient(135deg,#fb7185,#f97316)', '#fff7ed', { italic: true }],
  ['fv-mint-fresh', 'Mint Stamp', 'FRESH DROP', '100% ORIGINAL', F_SPACE, F_MONO, 800, 42, 1.5, '#065f46', '#047857', 'linear-gradient(135deg,#d1fae5,#a7f3d0)', '#10b981', { textTransform: 'uppercase' }],
  ['fv-glitch-vhs', 'VHS Glitch', 'REC 1998', 'PLAYBACK MODE', F_MONO, F_MONO, 800, 42, 2.5, '#ffffff', '#f43f5e', 'linear-gradient(135deg,#090d16,#1e293b)', '#38bdf8', { shadowCss: '-2px 0 #ef4444, 2px 0 #22d3ee', textTransform: 'uppercase' }],
  ['fv-confetti-yay', 'Celebration', 'LET’S GO!', 'PARTY TIME', F_IMPACT, F_SPACE, 800, 54, 2, '#ffffff', '#fde047', 'linear-gradient(135deg,#7c3aed,#ec4899)', '#fde047', { rotation: -3, textTransform: 'uppercase' }],
];

const BUSINESS_EDITORIAL_SEEDS: PresetSeed[] = [
  ['be-keynote-hero', 'Keynote Hero', 'The Next Chapter', 'ANNUAL PRODUCT KEYNOTE', F_SPACE, F_INTER, 800, 48, -1.2, '#0f172a', '#2563eb', 'linear-gradient(135deg,#f8fafc,#e2e8f0)', '#2563eb', {}],
  ['be-pitch-deck', 'Pitch Deck', 'SERIES A DECK', 'Q4 GROWTH STRATEGY', F_SPACE, F_MONO, 800, 44, 1, '#ffffff', '#38bdf8', 'linear-gradient(135deg,#0f172a,#1e3a8a)', '#38bdf8', { textTransform: 'uppercase' }],
  ['be-vogue-serif', 'Editorial Masthead', 'ATELIER', 'AUTUMN / WINTER ISSUE', F_PLAYFAIR, F_INTER, 700, 52, 4, '#0f172a', '#475569', 'linear-gradient(135deg,#fafaf9,#e7e5e4)', '#0f172a', { textTransform: 'uppercase' }],
  ['be-pull-quote', 'Editorial Quote', '“Design is clarity.”', '— CREATIVE REVIEW', F_PLAYFAIR, F_INTER, 600, 40, 0, '#1e293b', '#64748b', 'linear-gradient(135deg,#ffffff,#f1f5f9)', '#2563eb', { italic: true }],
  ['be-kpi-stat', 'Metric Callout', '+340% YoY', 'ACTIVE CREATOR GROWTH', F_SPACE, F_MONO, 900, 50, -1, '#10b981', '#e2e8f0', 'linear-gradient(135deg,#064e3b,#0f172a)', '#34d399', {}],
  ['be-swiss-grid', 'Swiss Minimal', '01 / SYSTEM', 'TYPOGRAPHY & STRUCTURE', F_INTER, F_MONO, 800, 42, -0.5, '#0f172a', '#ef4444', 'linear-gradient(135deg,#ffffff,#f4f4f5)', '#ef4444', { textTransform: 'uppercase' }],
  ['be-luxury-gold', 'Luxury Monogram', 'MAISON NOIR', 'ESTABLISHED 2026', F_PLAYFAIR, F_INTER, 700, 44, 3.5, '#f5d08a', '#cbd5e1', 'linear-gradient(135deg,#111827,#020617)', '#fbbf24', { textTransform: 'uppercase' }],
  ['be-tech-saas', 'SaaS Launch', 'Ship 10x Faster', 'LOCAL-FIRST WORKFLOW', F_SPACE, F_INTER, 800, 46, -1, '#f8fafc', '#60a5fa', 'linear-gradient(135deg,#0b1120,#1e293b)', '#38bdf8', {}],
  ['be-annual-report', 'Annual Report', '2026 IMPACT', 'SUSTAINABILITY REPORT', F_SPACE, F_INTER, 800, 44, 1.5, '#064e3b', '#047857', 'linear-gradient(135deg,#ecfdf5,#d1fae5)', '#059669', { textTransform: 'uppercase' }],
  ['be-press-release', 'Press Feature', 'FEATURED IN', 'DESIGN QUARTERLY', F_PLAYFAIR, F_MONO, 700, 40, 1, '#0f172a', '#64748b', 'linear-gradient(135deg,#f8fafc,#e0f2fe)', '#0284c7', {}],
  ['be-webinar-card', 'Webinar Title', 'LIVE MASTERCLASS', 'THURSDAY · 11AM PT', F_SPACE, F_MONO, 800, 40, 1, '#ffffff', '#bae6fd', 'linear-gradient(135deg,#1d4ed8,#0284c7)', '#7dd3fc', { textTransform: 'uppercase' }],
  ['be-founder-note', 'Founder Note', 'A Note From Us', 'BUILDING FOR CREATORS', F_PLAYFAIR, F_INTER, 700, 42, 0, '#1e293b', '#475569', 'linear-gradient(135deg,#fffbeb,#fef3c7)', '#b45309', { italic: true }],
  ['be-case-study', 'Case Study', 'CASE STUDY', 'HOW STUDIO SCALED 4X', F_INTER, F_SPACE, 900, 42, 1.5, '#ffffff', '#a5b4fc', 'linear-gradient(135deg,#312e81,#1e1b4b)', '#818cf8', { textTransform: 'uppercase' }],
  ['be-hiring-banner', 'Hiring Badge', 'WE’RE HIRING', 'REMOTE · DESIGN & ENG', F_SPACE, F_MONO, 800, 42, 1, '#ffffff', '#bfdbfe', 'linear-gradient(135deg,#2563eb,#4f46e5)', '#ffffff', { pillBg: true, pillColor: '#1d4ed8', textTransform: 'uppercase' }],
  ['be-book-cover', 'Editorial Title', 'MODERN CRAFT', 'ESSAYS ON DIGITAL ART', F_PLAYFAIR, F_INTER, 800, 46, 1.5, '#0f172a', '#334155', 'linear-gradient(135deg,#f5f3ff,#ede9fe)', '#6d28d9', { textTransform: 'uppercase' }],
];

const URGENCY_SALES_SEEDS: PresetSeed[] = [
  ['us-flash-sale', 'Flash Sale', 'FLASH SALE', 'UP TO 50% OFF TODAY', F_IMPACT, F_SPACE, 900, 58, 2, '#ffffff', '#fef08a', 'linear-gradient(135deg,#ef4444,#b91c1c)', '#fde047', { textTransform: 'uppercase', shadowCss: '0 4px 0 #7f1d1d' }],
  ['us-black-friday', 'Black Friday', 'BLACK FRIDAY', 'BIGGEST DROP OF THE YEAR', F_IMPACT, F_MONO, 900, 54, 2.5, '#facc15', '#ffffff', 'linear-gradient(135deg,#09090b,#18181b)', '#facc15', { textTransform: 'uppercase' }],
  ['us-last-chance', 'Last Chance', 'LAST CHANCE', 'ENDS AT MIDNIGHT', F_SPACE, F_MONO, 900, 44, 1.5, '#ffffff', '#fecaca', 'linear-gradient(135deg,#dc2626,#7f1d1d)', '#fca5a5', { pillBg: true, pillColor: '#dc2626', textTransform: 'uppercase' }],
  ['us-limited-drop', 'Limited Edition', 'LIMITED DROP', 'ONLY 100 UNITS MADE', F_IMPACT, F_INTER, 800, 52, 2.5, '#f8fafc', '#fb923c', 'linear-gradient(135deg,#1c1917,#0c0a09)', '#fb923c', { textTransform: 'uppercase' }],
  ['us-vip-access', 'VIP Early Access', 'VIP ACCESS', 'UNLOCK 24H EARLY', F_PLAYFAIR, F_MONO, 700, 44, 2, '#fde68a', '#e2e8f0', 'linear-gradient(135deg,#1e1b4b,#0f172a)', '#fbbf24', { textTransform: 'uppercase' }],
  ['us-cyber-monday', 'Cyber Deal', 'CYBER DEAL', 'SAVE 40% WITH CODE', F_MONO, F_SPACE, 800, 42, 2, '#22d3ee', '#ffffff', 'linear-gradient(135deg,#0f172a,#1e3a8a)', '#22d3ee', { textTransform: 'uppercase', shadowCss: '0 0 12px rgba(34,211,238,0.65)' }],
  ['us-bogo-offer', 'BOGO Promo', 'BUY 1 GET 1', 'FREE THIS WEEKEND', F_IMPACT, F_SPACE, 900, 52, 1.5, '#ffffff', '#bbf7d0', 'linear-gradient(135deg,#16a34a,#15803d)', '#bbf7d0', { textTransform: 'uppercase', rotation: -2 }],
  ['us-new-arrivals', 'New Arrivals', 'NEW ARRIVALS', 'SHOP THE COLLECTION', F_SPACE, F_INTER, 800, 44, 2, '#0f172a', '#475569', 'linear-gradient(135deg,#fef3c7,#fde68a)', '#d97706', { textTransform: 'uppercase' }],
  ['us-free-shipping', 'Free Shipping', 'FREE SHIPPING', 'ON ORDERS OVER $50', F_SPACE, F_INTER, 800, 42, 1.2, '#ffffff', '#e0f2fe', 'linear-gradient(135deg,#0284c7,#0369a1)', '#7dd3fc', { textTransform: 'uppercase' }],
  ['us-sold-out', 'Sold Out Stamp', 'BACK IN STOCK', 'RESTOCKED NOW', F_IMPACT, F_MONO, 800, 50, 2, '#f97316', '#ffffff', 'linear-gradient(135deg,#18181b,#27272a)', '#f97316', { textTransform: 'uppercase', rotation: -3 }],
  ['us-early-bird', 'Early Bird', 'EARLY BIRD', 'SAVE 30% BEFORE FRIDAY', F_SPACE, F_INTER, 800, 44, 1, '#064e3b', '#047857', 'linear-gradient(135deg,#a7f3d0,#6ee7b7)', '#059669', { textTransform: 'uppercase' }],
  ['us-mega-clearance', 'Clearance Tag', 'CLEARANCE', 'FINAL MARKDOWNS', F_IMPACT, F_SPACE, 900, 56, 2, '#fde047', '#ffffff', 'linear-gradient(135deg,#be123c,#881337)', '#fde047', { textTransform: 'uppercase' }],
  ['us-promo-code', 'Promo Code Box', 'CODE: WAVE25', '25% OFF EVERYTHING', F_MONO, F_SPACE, 800, 38, 1.5, '#ffffff', '#c7d2fe', 'linear-gradient(135deg,#4f46e5,#3730a3)', '#a5b4fc', { pillBg: true, pillColor: '#312e81', textTransform: 'uppercase' }],
  ['us-countdown', '24H Countdown', '24 HOURS ONLY', 'DON’T MISS OUT', F_IMPACT, F_MONO, 900, 52, 2, '#ffffff', '#fdba74', 'linear-gradient(135deg,#ea580c,#9a3412)', '#fed7aa', { textTransform: 'uppercase' }],
  ['us-member-perk', 'Member Exclusive', 'MEMBERS ONLY', 'EXTRA 15% AT CHECKOUT', F_PLAYFAIR, F_SPACE, 700, 42, 1.5, '#f8fafc', '#c4b5fd', 'linear-gradient(135deg,#3b0764,#1e1b4b)', '#c084fc', { textTransform: 'uppercase' }],
];

const FOOD_DRINKS_SEEDS: PresetSeed[] = [
  ['fd-espresso-bar', 'Artisan Coffee', 'FRESH ROAST', 'SINGLE ORIGIN ESPRESSO', F_PLAYFAIR, F_INTER, 700, 46, 1.5, '#fef3c7', '#d6d3d1', 'linear-gradient(135deg,#292524,#1c1917)', '#f59e0b', { textTransform: 'uppercase' }],
  ['fd-brunch-club', 'Sunday Brunch', 'Brunch Club', 'MIMOSAS & PANCAKES', F_PLAYFAIR, F_SPACE, 800, 48, 0, '#7c2d12', '#c2410c', 'linear-gradient(135deg,#ffedd5,#fed7aa)', '#ea580c', { italic: true }],
  ['fd-wood-pizza', 'Wood-Fired Pizza', 'HOT & FRESH', 'WOOD-FIRED SOURDOUGH', F_IMPACT, F_SPACE, 900, 54, 2, '#fef08a', '#ffffff', 'linear-gradient(135deg,#991b1b,#7c2d12)', '#fbbf24', { textTransform: 'uppercase' }],
  ['fd-matcha-house', 'Matcha Bar', 'CEREMONIAL', 'ICED OAT MATCHA', F_SPACE, F_MONO, 800, 42, 2, '#14532d', '#166534', 'linear-gradient(135deg,#dcfce7,#bbf7d0)', '#16a34a', { textTransform: 'uppercase' }],
  ['fd-bakery-warm', 'French Bakery', 'Boulangerie', 'BAKED FRESH DAILY', F_PLAYFAIR, F_INTER, 700, 48, 0.5, '#78350f', '#92400e', 'linear-gradient(135deg,#fef9c3,#fde68a)', '#b45309', { italic: true }],
  ['fd-happy-hour', 'Happy Hour', 'HAPPY HOUR', '5PM – 7PM · CRAFT COCKTAILS', F_IMPACT, F_SPACE, 800, 54, 2.5, '#f9a8d4', '#f8fafc', 'linear-gradient(135deg,#4c0519,#831843)', '#f472b6', { textTransform: 'uppercase' }],
  ['fd-street-tacos', 'Taco Night', 'TACO TUESDAY', 'HANDMADE CORN TORTILLAS', F_IMPACT, F_SPACE, 900, 52, 2, '#fde047', '#ffffff', 'linear-gradient(135deg,#ea580c,#dc2626)', '#fde047', { rotation: -2, textTransform: 'uppercase' }],
  ['fd-chef-special', 'Chef Special', 'Chef’s Table', 'SEASONAL TASTING MENU', F_PLAYFAIR, F_INTER, 700, 44, 0.5, '#f8fafc', '#fbbf24', 'linear-gradient(135deg,#0f172a,#1e293b)', '#fbbf24', { italic: true }],
  ['fd-boba-tea', 'Boba Shop', 'BOBA TIME', 'BROWN SUGAR MILK TEA', F_SPACE, F_INTER, 900, 46, 0.5, '#701a75', '#a21caf', 'linear-gradient(135deg,#fae8ff,#f5d0fe)', '#c026d3', {}],
  ['fd-organic-juice', 'Cold Pressed', '100% ORGANIC', 'COLD-PRESSED GREENS', F_SPACE, F_MONO, 800, 42, 1.5, '#ffffff', '#dcfce7', 'linear-gradient(135deg,#15803d,#047857)', '#86efac', { textTransform: 'uppercase' }],
  ['fd-burger-joint', 'Smash Burger', 'SMASHED!', 'DOUBLE CHEDDAR STACK', F_IMPACT, F_SPACE, 900, 56, 1.5, '#ffffff', '#fde047', 'linear-gradient(135deg,#b45309,#78350f)', '#fbbf24', { strokeColor: '#451a03', strokeWidth: 2, textTransform: 'uppercase' }],
  ['fd-ramen-house', 'Ramen Bar', 'RAMEN HOUSE', 'SLOW-SIMMERED BROTH', F_SPACE, F_MONO, 800, 44, 2, '#fef2f2', '#fca5a5', 'linear-gradient(135deg,#7f1d1d,#18181b)', '#ef4444', { textTransform: 'uppercase' }],
  ['fd-gelato-summer', 'Gelato Scoop', 'Dolce Gelato', 'PISTACHIO & BERRY', F_PLAYFAIR, F_INTER, 700, 46, 0, '#0c4a6e', '#0369a1', 'linear-gradient(135deg,#e0f2fe,#fce7f3)', '#ec4899', { italic: true }],
  ['fd-wine-bar', 'Natural Wine', 'VIN NATUREL', 'CELLAR SELECTION', F_PLAYFAIR, F_INTER, 600, 44, 3, '#fecdd3', '#e2e8f0', 'linear-gradient(135deg,#3b0764,#4c0519)', '#fda4af', { textTransform: 'uppercase' }],
  ['fd-farm-table', 'Farmers Market', 'FARM TO TABLE', 'LOCAL HARVEST MENU', F_PLAYFAIR, F_SPACE, 700, 42, 1.5, '#3f6212', '#4d7c0f', 'linear-gradient(135deg,#f7fee7,#ecfccb)', '#65a30d', { textTransform: 'uppercase' }],
];

const EVENTS_MUSIC_SEEDS: PresetSeed[] = [
  ['em-jazz-fest', 'Jazz Festival', 'SUMMER JAZZ', 'LIVE AT THE PAVILION', F_PLAYFAIR, F_MONO, 800, 48, 2, '#fde68a', '#ffffff', 'linear-gradient(135deg,#1e1b4b,#7c2d12)', '#fbbf24', { textTransform: 'uppercase' }],
  ['em-world-tour', 'World Tour', 'WORLD TOUR', '2026 LIVE DATES', F_IMPACT, F_MONO, 900, 56, 3, '#ffffff', '#38bdf8', 'linear-gradient(135deg,#020617,#1e3a8a)', '#38bdf8', { textTransform: 'uppercase' }],
  ['em-vinyl-night', 'Vinyl Night', 'VINYL NIGHT', 'DEEP CUTS & LO-FI', F_SPACE, F_MONO, 800, 46, 1.5, '#fb923c', '#f8fafc', 'linear-gradient(135deg,#18181b,#3f3f46)', '#fb923c', { textTransform: 'uppercase' }],
  ['em-rooftop-dj', 'Rooftop DJ', 'ROOFTOP SET', 'SUNSET SESSIONS · 8PM', F_IMPACT, F_SPACE, 800, 54, 2, '#f472b6', '#fde68a', 'linear-gradient(135deg,#4c1d95,#be185d)', '#f472b6', { textTransform: 'uppercase' }],
  ['em-gallery-open', 'Gallery Opening', 'EXHIBITION 07', 'CONTEMPORARY FORMS', F_PLAYFAIR, F_INTER, 600, 42, 3, '#0f172a', '#475569', 'linear-gradient(135deg,#ffffff,#e2e8f0)', '#0f172a', { textTransform: 'uppercase' }],
  ['em-indie-live', 'Indie Showcase', 'INDIE ALIVE', 'DOORS OPEN 7:30PM', F_SPACE, F_MONO, 900, 48, -0.5, '#bef264', '#ffffff', 'linear-gradient(135deg,#064e3b,#0f172a)', '#a3e635', { textTransform: 'uppercase' }],
  ['em-club-midnight', 'Club Midnight', 'AFTER HOURS', 'WAREHOUSE SOUND SYSTEM', F_IMPACT, F_MONO, 900, 54, 3, '#22d3ee', '#c084fc', 'linear-gradient(135deg,#09090b,#3b0764)', '#22d3ee', { shadowCss: '0 0 14px rgba(34,211,238,0.7)', textTransform: 'uppercase' }],
  ['em-acoustic-session', 'Acoustic Live', 'Unplugged', 'INTIMATE STUDIO SESSION', F_PLAYFAIR, F_INTER, 700, 48, 0.5, '#fffbeb', '#fed7aa', 'linear-gradient(135deg,#78350f,#451a03)', '#fbbf24', { italic: true }],
  ['em-album-out', 'Album Release', 'OUT NOW', 'STREAM EVERYWHERE', F_SPACE, F_MONO, 900, 50, 2, '#ffffff', '#a5b4fc', 'linear-gradient(135deg,#4f46e5,#0ea5e9)', '#ffffff', { textTransform: 'uppercase' }],
  ['em-tech-summit', 'Tech Summit', 'FUTURE CONF', 'SAN FRANCISCO · OCT 14', F_SPACE, F_MONO, 800, 44, 1.5, '#ffffff', '#38bdf8', 'linear-gradient(135deg,#0f172a,#1d4ed8)', '#38bdf8', { textTransform: 'uppercase' }],
  ['em-comedy-night', 'Comedy Club', 'STAND-UP LIVE', 'FRIDAY NIGHT LAUGHS', F_IMPACT, F_SPACE, 900, 52, 2, '#facc15', '#ffffff', 'linear-gradient(135deg,#dc2626,#991b1b)', '#facc15', { textTransform: 'uppercase', rotation: -2 }],
  ['em-film-premiere', 'Film Festival', 'OFFICIAL SELECTION', 'INDEPENDENT FILM FEST', F_PLAYFAIR, F_INTER, 700, 38, 3, '#fef08a', '#e2e8f0', 'linear-gradient(135deg,#111827,#1f2937)', '#fbbf24', { textTransform: 'uppercase' }],
  ['em-charity-gala', 'Evening Gala', 'Gala Night', 'BLACK TIE BENEFIT', F_PLAYFAIR, F_INTER, 700, 48, 1, '#f5d08a', '#f8fafc', 'linear-gradient(135deg,#090d16,#1e293b)', '#fbbf24', { italic: true }],
  ['em-workshop-day', 'Creative Workshop', 'HANDS-ON LAB', 'DESIGN & MOTION DAY', F_SPACE, F_INTER, 800, 44, 1, '#0f172a', '#2563eb', 'linear-gradient(135deg,#dbeafe,#e0e7ff)', '#2563eb', { textTransform: 'uppercase' }],
  ['em-open-mic', 'Open Mic', 'OPEN MIC', 'EVERY WEDNESDAY · 8PM', F_IMPACT, F_MONO, 800, 54, 2, '#ffffff', '#fda4af', 'linear-gradient(135deg,#881337,#4c0519)', '#fb7185', { textTransform: 'uppercase' }],
];

const FAMILY_LIFESTYLE_SEEDS: PresetSeed[] = [
  ['fl-golden-hour', 'Golden Hour', 'Golden Hour', 'CHASING WARM LIGHT', F_PLAYFAIR, F_INTER, 700, 48, 0.5, '#78350f', '#b45309', 'linear-gradient(135deg,#fef3c7,#fde68a)', '#d97706', { italic: true }],
  ['fl-save-date', 'Save The Date', 'Save the Date', 'JUNE 21 · NAPA VALLEY', F_SCRIPT, F_INTER, 700, 46, 0.5, '#1e293b', '#64748b', 'linear-gradient(135deg,#fdf2f8,#fce7f3)', '#db2777', { italic: true }],
  ['fl-sunday-slow', 'Sunday Morning', 'slow mornings', 'coffee & sunlight', F_PLAYFAIR, F_INTER, 600, 46, 0, '#44403c', '#78716c', 'linear-gradient(135deg,#fafaf9,#f5f5f4)', '#a8a29e', { italic: true }],
  ['fl-travel-diary', 'Travel Journal', 'WANDERLUST', 'AMALFI COAST 2026', F_SPACE, F_MONO, 800, 44, 3, '#0c4a6e', '#0369a1', 'linear-gradient(135deg,#e0f2fe,#bae6fd)', '#0284c7', { textTransform: 'uppercase' }],
  ['fl-cozy-home', 'Cozy Interior', 'Home Sweet Home', 'MINIMAL LIVING', F_PLAYFAIR, F_INTER, 700, 42, 0.5, '#3f3f46', '#71717a', 'linear-gradient(135deg,#f4f4f5,#e4e4e7)', '#52525b', {}],
  ['fl-baby-welcome', 'Baby Announcement', 'Welcome Baby', 'OUR GREATEST JOY', F_PLAYFAIR, F_SPACE, 700, 46, 0.5, '#334155', '#64748b', 'linear-gradient(135deg,#eff6ff,#fdf2f8)', '#60a5fa', { italic: true }],
  ['fl-wellness-calm', 'Wellness Studio', 'BREATHE DEEP', 'MINDFUL MOVEMENT', F_SPACE, F_INTER, 700, 42, 3, '#065f46', '#047857', 'linear-gradient(135deg,#ecfdf5,#d1fae5)', '#10b981', { textTransform: 'uppercase' }],
  ['fl-botanical-note', 'Botanical Print', 'Wild Flora', 'BOTANICAL COLLECTION', F_PLAYFAIR, F_INTER, 700, 48, 0.5, '#14532d', '#15803d', 'linear-gradient(135deg,#f0fdf4,#dcfce7)', '#16a34a', { italic: true }],
  ['fl-birthday-wish', 'Birthday Card', 'HAPPY BIRTHDAY', 'MAKE A WISH!', F_SPACE, F_PLAYFAIR, 900, 44, 1, '#be185d', '#9d174d', 'linear-gradient(135deg,#fce7f3,#fef3c7)', '#ec4899', { textTransform: 'uppercase' }],
  ['fl-summer-escape', 'Summer Postcard', 'Summer Escape', 'WISH YOU WERE HERE', F_PLAYFAIR, F_MONO, 800, 46, 0, '#ffffff', '#fef08a', 'linear-gradient(135deg,#0ea5e9,#38bdf8)', '#fde047', { italic: true }],
  ['fl-grateful-heart', 'Gratitude Card', 'Thank You', 'WITH LOVE & GRATITUDE', F_PLAYFAIR, F_INTER, 700, 50, 0.5, '#7c2d12', '#9a3412', 'linear-gradient(135deg,#fff7ed,#ffedd5)', '#ea580c', { italic: true }],
  ['fl-pet-club', 'Pet Portrait', 'BEST FRIEND', 'PAW-SOME MEMORIES', F_SPACE, F_INTER, 800, 44, 1, '#1e3a8a', '#2563eb', 'linear-gradient(135deg,#dbeafe,#ede9fe)', '#3b82f6', { textTransform: 'uppercase' }],
  ['fl-fitness-flow', 'Fitness Goal', 'MOVE DAILY', 'STRENGTH & BALANCE', F_IMPACT, F_SPACE, 800, 52, 2.5, '#ffffff', '#6ee7b7', 'linear-gradient(135deg,#0f172a,#065f46)', '#34d399', { textTransform: 'uppercase' }],
  ['fl-aesthetic-quote', 'Aesthetic Minimal', 'stay curious.', 'LITTLE MOMENTS MATTER', F_PLAYFAIR, F_MONO, 600, 46, 0, '#1e1b4b', '#6366f1', 'linear-gradient(135deg,#eef2ff,#f5f3ff)', '#6366f1', { italic: true }],
  ['fl-holiday-warm', 'Holiday Greeting', 'Warm Wishes', 'SEASON’S GREETINGS', F_PLAYFAIR, F_INTER, 700, 46, 0.5, '#fef3c7', '#fecdd3', 'linear-gradient(135deg,#7f1d1d,#14532d)', '#fbbf24', { italic: true }],
];

export const SHARED_TEXT_PRESETS: readonly TextStylePreset[] = [
  ...buildCategory('Creator & Video', CREATOR_VIDEO_SEEDS),
  ...buildCategory('Fun/Stickers & Vibes', FUN_VIBES_SEEDS),
  ...buildCategory('Business/Editorial', BUSINESS_EDITORIAL_SEEDS),
  ...buildCategory('Urgency/Sales', URGENCY_SALES_SEEDS),
  ...buildCategory('Food & Drinks', FOOD_DRINKS_SEEDS),
  ...buildCategory('Events/Music', EVENTS_MUSIC_SEEDS),
  ...buildCategory('Family/Lifestyle/Aesthetic', FAMILY_LIFESTYLE_SEEDS),
];
