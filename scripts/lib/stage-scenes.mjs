/**
 * Starter scene templates for studio.gleedwave.ai/stage.
 *
 * Each scene is a plain-JSON layout of primitives + lights (always renderable,
 * even fully offline) plus optional library "props" that reference CC0 models
 * by id. The upload script resolves every prop against the generated
 * models-index and drops any that don't exist, so a scene can never point at a
 * missing file.
 *
 * Prop `size` = target largest dimension in Stage world units (the viewport
 * normalises imported meshes to 2 units, then applies size/2).
 */

export function slugify(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function modelId(source, kit, name) {
  return `${source}-${slugify(kit)}-${slugify(name)}`;
}

const k = (kit, name, o) => ({ model: modelId('kenney', kit, name), ...o });

const prim = (name, primitive, position, scale, material = {}, rotation = [0, 0, 0]) => ({
  name,
  kind: 'primitive',
  primitive,
  position,
  rotation,
  scale,
  material,
});

const light = (name, lightKind, position, rotation, o = {}) => ({
  name,
  kind: 'light',
  position,
  rotation,
  scale: [1, 1, 1],
  light: {
    lightKind,
    color: o.color ?? '#ffffff',
    intensity: o.intensity ?? 1.8,
    distance: o.distance ?? 18,
    angle: o.angle ?? Math.PI / 4,
    penumbra: o.penumbra ?? 0.55,
    castShadow: o.castShadow ?? true,
  },
});

const floor = (color, size = 2.4, rough = 0.85) =>
  prim('Floor', 'plane', [0, 0.002, 0], [size, 1, size], { color, roughness: rough, metalness: 0, clearcoat: 0 });

const softRig = (o = {}) => [
  light('Key Softbox', 'area', [3.6, 4.8, 3.8], [-45, 35, 0], { intensity: o.key ?? 1.7 }),
  light('Fill Light', 'point', [-3.8, 2.6, 2.4], [0, 0, 0], { intensity: o.fill ?? 0.9, castShadow: false, color: o.fillColor ?? '#e0f2fe' }),
  light('Rim Light', 'spot', [-2.4, 3.6, -3.4], [-35, -140, 0], { intensity: o.rim ?? 1.4, color: o.rimColor ?? '#ffffff' }),
];

const env = (o) => ({
  lightingPreset: 'studio-softbox',
  envIntensity: 1.1,
  exposure: 1.05,
  showGrid: false,
  contactShadows: true,
  ...o,
});

export function buildStarterScenes() {
  return [
    // ───────────────────────── Product & Abstract (primitives only) ─────────────────────────
    {
      id: 'product-hero-podium',
      name: 'Product Hero Podium',
      description: 'Classic plinth with a chrome hero shape, soft key and rim light.',
      category: 'Product',
      tags: ['product', 'podium', 'hero', 'clean'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#f8fafc', bgGradientBottom: '#dde6f2' }),
      nodes: [
        prim('Display Plinth', 'cylinder', [0, 0.18, 0], [1.55, 0.36, 1.55], { color: '#e2e8f0', roughness: 0.38, metalness: 0.08, clearcoat: 0.25 }),
        prim('Hero Sculpture', 'torusKnot', [0, 1.38, 0], [0.82, 0.82, 0.82], { color: '#2563eb', roughness: 0.18, metalness: 0.6, clearcoat: 0.5 }, [0, 22, 0]),
        prim('Frosted Orb', 'sphere', [1.55, 0.46, 0.65], [0.46, 0.46, 0.46], { color: '#bae6fd', roughness: 0.16, metalness: 0, clearcoat: 0.7, transmission: 0.86, opacity: 0.9 }),
        ...softRig(),
      ],
      props: [],
    },
    {
      id: 'cosmetics-trio-pedestals',
      name: 'Cosmetics Trio Pedestals',
      description: 'Three stepped pastel pedestals with pearl spheres on a warm cyclorama.',
      category: 'Product',
      tags: ['cosmetics', 'beauty', 'pedestal', 'pastel'],
      environment: env({ backgroundType: 'cyclorama', cycloramaColor: '#fde7e4', lightingPreset: 'product-clean-white' }),
      nodes: [
        prim('Pedestal Low', 'cylinder', [-1.5, 0.25, 0.2], [0.9, 0.36, 0.9], { color: '#fbcfe8', roughness: 0.5, metalness: 0 }),
        prim('Pedestal Mid', 'cylinder', [0, 0.45, -0.2], [0.9, 0.64, 0.9], { color: '#fed7aa', roughness: 0.5, metalness: 0 }),
        prim('Pedestal High', 'cylinder', [1.5, 0.7, 0.2], [0.9, 1, 0.9], { color: '#ddd6fe', roughness: 0.5, metalness: 0 }),
        prim('Pearl A', 'sphere', [-1.5, 0.8, 0.2], [0.34, 0.34, 0.34], { color: '#fff7ed', roughness: 0.2, metalness: 0.1, clearcoat: 0.8 }),
        prim('Pearl B', 'sphere', [0, 1.2, -0.2], [0.34, 0.34, 0.34], { color: '#fff7ed', roughness: 0.2, metalness: 0.1, clearcoat: 0.8 }),
        prim('Pearl C', 'sphere', [1.5, 1.7, 0.2], [0.34, 0.34, 0.34], { color: '#fff7ed', roughness: 0.2, metalness: 0.1, clearcoat: 0.8 }),
        ...softRig({ key: 1.9 }),
      ],
      props: [],
    },
    {
      id: 'geometric-still-life',
      name: 'Geometric Still Life',
      description: 'Minimal arrangement of box, cone, torus and sphere in muted tones.',
      category: 'Abstract',
      tags: ['geometric', 'minimal', 'still life', 'shapes'],
      environment: env({ backgroundType: 'solid', bgColor: '#e7e5e4', lightingPreset: 'product-clean-white' }),
      nodes: [
        floor('#f5f5f4', 2.6),
        prim('Block', 'box', [-1.1, 0.6, 0], [1, 1, 1], { color: '#78716c', roughness: 0.7, metalness: 0 }, [0, 18, 0]),
        prim('Cone', 'cone', [0.2, 0.75, -0.6], [0.8, 1, 0.8], { color: '#d97706', roughness: 0.45, metalness: 0.05 }),
        prim('Ring', 'torus', [1.2, 0.8, 0.5], [0.8, 0.8, 0.8], { color: '#0f766e', roughness: 0.3, metalness: 0.2 }, [75, 0, 0]),
        prim('Ball', 'sphere', [-0.2, 0.43, 1.0], [0.5, 0.5, 0.5], { color: '#fafaf9', roughness: 0.25, metalness: 0, clearcoat: 0.6 }),
        ...softRig({ key: 1.6 }),
      ],
      props: [],
    },
    {
      id: 'neon-dark-stage',
      name: 'Neon Dark Stage',
      description: 'Dark moody set with glowing rings and cyan/magenta spotlights.',
      category: 'Abstract',
      tags: ['neon', 'dark', 'glow', 'tech'],
      environment: env({ backgroundType: 'solid', bgColor: '#05060d', lightingPreset: 'dark-moody', envIntensity: 0.45, exposure: 1.1, showGrid: true }),
      nodes: [
        prim('Stage Disc', 'cylinder', [0, 0.06, 0], [2, 0.12, 2], { color: '#111827', roughness: 0.25, metalness: 0.7 }),
        prim('Neon Ring Cyan', 'torus', [0, 1.1, 0], [1.2, 1.2, 1.2], { color: '#22d3ee', emissive: '#22d3ee', emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 }, [90, 0, 0]),
        prim('Neon Ring Magenta', 'torus', [0, 1.1, 0], [0.8, 0.8, 0.8], { color: '#f472b6', emissive: '#f472b6', emissiveIntensity: 2.4, roughness: 0.4, metalness: 0 }, [90, 0, 0]),
        prim('Core Orb', 'sphere', [0, 1.1, 0], [0.32, 0.32, 0.32], { color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.6, roughness: 0.2, metalness: 0 }),
        light('Cyan Spot', 'spot', [-3, 3.6, 2.2], [-40, -50, 0], { color: '#22d3ee', intensity: 2.6 }),
        light('Magenta Spot', 'spot', [3, 3.6, 2.2], [-40, 50, 0], { color: '#f472b6', intensity: 2.6 }),
      ],
      props: [],
    },
    {
      id: 'glass-spheres-showcase',
      name: 'Glass Spheres Showcase',
      description: 'Transmissive glass orbs of varying size catching golden-hour light.',
      category: 'Abstract',
      tags: ['glass', 'spheres', 'golden hour', 'materials'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#fde68a', bgGradientBottom: '#fb923c', lightingPreset: 'golden-hour' }),
      nodes: [
        floor('#fef3c7', 2.6, 0.4),
        prim('Orb Large', 'sphere', [-0.9, 0.85, 0], [1, 1, 1], { color: '#e0f2fe', roughness: 0.05, metalness: 0, clearcoat: 1, transmission: 0.95, opacity: 0.9, ior: 1.52 }),
        prim('Orb Medium', 'sphere', [0.8, 0.55, 0.4], [0.64, 0.64, 0.64], { color: '#fde68a', roughness: 0.05, metalness: 0, clearcoat: 1, transmission: 0.9, opacity: 0.9, ior: 1.45 }),
        prim('Orb Small', 'sphere', [0.1, 0.3, 1.1], [0.35, 0.35, 0.35], { color: '#fecaca', roughness: 0.05, metalness: 0, clearcoat: 1, transmission: 0.9, opacity: 0.9, ior: 1.6 }),
        light('Sun', 'directional', [4, 3.2, 3], [-30, 55, 0], { color: '#ffd9a0', intensity: 2.4 }),
        light('Sky Fill', 'point', [-3, 2.4, 3], [0, 0, 0], { color: '#bfdbfe', intensity: 0.8, castShadow: false }),
      ],
      props: [],
    },

    // ───────────────────────── Interiors ─────────────────────────
    {
      id: 'tech-desk-setup',
      name: 'Tech Desk Setup',
      description: 'Home-office desk with screen, keyboard, laptop, lamp and plant.',
      category: 'Interiors',
      tags: ['desk', 'office', 'computer', 'workspace'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#e2e8f0', bgGradientBottom: '#cbd5e1' }),
      nodes: [floor('#d6d3d1', 2.4), ...softRig()],
      props: [
        k('furniture', 'rugRectangle', { position: [0, 0, 0.3], rotation: [0, 0, 0], size: 3.2 }),
        k('furniture', 'desk', { position: [0, 0, -0.4], rotation: [0, 0, 0], size: 2.4 }),
        k('furniture', 'computerScreen', { position: [-0.45, 0.75, -0.55], rotation: [0, 0, 0], size: 0.85 }),
        k('furniture', 'computerKeyboard', { position: [-0.45, 0.75, -0.15], rotation: [0, 0, 0], size: 0.62 }),
        k('furniture', 'computerMouse', { position: [0.05, 0.75, -0.15], rotation: [0, 0, 0], size: 0.12 }),
        k('furniture', 'laptop', { position: [0.7, 0.75, -0.3], rotation: [0, -20, 0], size: 0.62 }),
        k('furniture', 'lampRoundTable', { position: [1.0, 0.75, -0.7], rotation: [0, 0, 0], size: 0.55 }),
        k('furniture', 'chairDesk', { position: [-0.3, 0, 0.6], rotation: [0, 160, 0], size: 1.1 }),
        k('furniture', 'pottedPlant', { position: [-1.6, 0, -0.6], rotation: [0, 0, 0], size: 1.1 }),
      ],
    },
    {
      id: 'living-room-lounge',
      name: 'Living Room Lounge',
      description: 'Sofa, coffee table, TV cabinet and floor lamp on a round rug.',
      category: 'Interiors',
      tags: ['living room', 'sofa', 'furniture', 'interior'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#f1f5f9', bgGradientBottom: '#d9e2ef' }),
      nodes: [floor('#d6c7b2', 2.6), ...softRig({ key: 1.5 })],
      props: [
        k('furniture', 'rugRound', { position: [0, 0, 0.2], rotation: [0, 0, 0], size: 3 }),
        k('furniture', 'loungeSofa', { position: [0, 0, -1.2], rotation: [0, 0, 0], size: 2.3 }),
        k('furniture', 'tableCoffee', { position: [0, 0, 0.25], rotation: [0, 0, 0], size: 1.1 }),
        k('furniture', 'pillow', { position: [-0.6, 0.45, -1.2], rotation: [0, 15, 0], size: 0.45 }),
        k('furniture', 'pillowBlue', { position: [0.6, 0.45, -1.2], rotation: [0, -15, 0], size: 0.45 }),
        k('furniture', 'cabinetTelevision', { position: [0, 0, 2.0], rotation: [0, 180, 0], size: 1.6 }),
        k('furniture', 'televisionModern', { position: [0, 0.5, 2.0], rotation: [0, 180, 0], size: 1.2 }),
        k('furniture', 'lampRoundFloor', { position: [1.9, 0, -1.1], rotation: [0, 0, 0], size: 1.6 }),
        k('furniture', 'plantSmall1', { position: [-1.8, 0, -1.2], rotation: [0, 0, 0], size: 0.7 }),
      ],
    },
    {
      id: 'bedroom-retreat',
      name: 'Bedroom Retreat',
      description: 'Double bed with bedside tables, lamps, bookcase and rug.',
      category: 'Interiors',
      tags: ['bedroom', 'bed', 'furniture', 'cozy'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#fdf2f8', bgGradientBottom: '#e9d5ff', lightingPreset: 'golden-hour' }),
      nodes: [floor('#e7d9c9', 2.6), ...softRig({ key: 1.4 })],
      props: [
        k('furniture', 'rugRectangle', { position: [0, 0, 0.4], rotation: [0, 0, 0], size: 3.2 }),
        k('furniture', 'bedDouble', { position: [0, 0, -0.6], rotation: [0, 0, 0], size: 2.6 }),
        k('furniture', 'sideTable', { position: [-1.7, 0, -1.1], rotation: [0, 0, 0], size: 0.7 }),
        k('furniture', 'sideTableDrawers', { position: [1.7, 0, -1.1], rotation: [0, 0, 0], size: 0.7 }),
        k('furniture', 'lampSquareTable', { position: [-1.7, 0.7, -1.1], rotation: [0, 0, 0], size: 0.5 }),
        k('furniture', 'lampRoundTable', { position: [1.7, 0.7, -1.1], rotation: [0, 0, 0], size: 0.5 }),
        k('furniture', 'bookcaseClosedDoors', { position: [-2.3, 0, 0.8], rotation: [0, 90, 0], size: 1.8 }),
        k('furniture', 'plantSmall2', { position: [2.2, 0, 1.0], rotation: [0, 0, 0], size: 0.7 }),
      ],
    },
    {
      id: 'modern-kitchen',
      name: 'Modern Kitchen',
      description: 'Run of cabinets with fridge, stove, coffee machine and bar stools.',
      category: 'Interiors',
      tags: ['kitchen', 'appliances', 'cabinets', 'interior'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#f8fafc', bgGradientBottom: '#e2e8f0' }),
      nodes: [floor('#cbd5e1', 2.6, 0.5), ...softRig({ key: 1.6 })],
      props: [
        k('furniture', 'kitchenFridgeLarge', { position: [-1.6, 0, -1.5], rotation: [0, 0, 0], size: 2.0 }),
        k('furniture', 'kitchenCabinet', { position: [-0.7, 0, -1.5], rotation: [0, 0, 0], size: 1.0 }),
        k('furniture', 'kitchenStove', { position: [0.3, 0, -1.5], rotation: [0, 0, 0], size: 1.0 }),
        k('furniture', 'kitchenSink', { position: [1.3, 0, -1.5], rotation: [0, 0, 0], size: 1.0 }),
        k('furniture', 'hoodModern', { position: [0.3, 1.5, -1.6], rotation: [0, 0, 0], size: 1.0 }),
        k('furniture', 'kitchenCoffeeMachine', { position: [-0.7, 0.95, -1.5], rotation: [0, 0, 0], size: 0.4 }),
        k('furniture', 'kitchenBar', { position: [0, 0, 0.3], rotation: [0, 0, 0], size: 2.2 }),
        k('furniture', 'stoolBar', { position: [-0.6, 0, 1.0], rotation: [0, 0, 0], size: 0.9 }),
        k('furniture', 'stoolBar', { position: [0.6, 0, 1.0], rotation: [0, 0, 0], size: 0.9 }),
      ],
    },

    // ───────────────────────── Food & Drink ─────────────────────────
    {
      id: 'diner-table-spread',
      name: 'Diner Table Spread',
      description: 'Burger, fries, soda and a slice of pie laid out on a round table.',
      category: 'Food & Drink',
      tags: ['burger', 'fries', 'diner', 'food photography'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#fef3c7', bgGradientBottom: '#fde68a', lightingPreset: 'golden-hour' }),
      nodes: [...softRig({ key: 1.9 })],
      props: [
        k('furniture', 'tableRound', { position: [0, 0, 0], rotation: [0, 0, 0], size: 2.6 }),
        k('food', 'plate-dinner', { position: [-0.3, 0.77, 0.1], rotation: [0, 0, 0], size: 0.62 }),
        k('food', 'burger-cheese-double', { position: [-0.3, 0.8, 0.1], rotation: [0, 20, 0], size: 0.38 }),
        k('food', 'fries', { position: [0.45, 0.77, -0.1], rotation: [0, -25, 0], size: 0.36 }),
        k('food', 'soda', { position: [0.15, 0.77, 0.55], rotation: [0, 0, 0], size: 0.38 }),
        k('food', 'pie', { position: [-0.8, 0.77, -0.35], rotation: [0, 0, 0], size: 0.45 }),
        k('food', 'shaker-salt', { position: [0.7, 0.77, 0.4], rotation: [0, 0, 0], size: 0.2 }),
        k('food', 'shaker-pepper', { position: [0.82, 0.77, 0.32], rotation: [0, 0, 0], size: 0.2 }),
      ],
    },
    {
      id: 'cafe-breakfast-flatlay',
      name: 'Café Breakfast Table',
      description: 'Pancakes, coffee, croissant and fruit styled for a cozy café shot.',
      category: 'Food & Drink',
      tags: ['breakfast', 'coffee', 'pancakes', 'cafe'],
      environment: env({ backgroundType: 'solid', bgColor: '#f5ebe0', lightingPreset: 'product-clean-white' }),
      nodes: [...softRig({ key: 1.7 })],
      props: [
        k('furniture', 'table', { position: [0, 0, 0], rotation: [0, 0, 0], size: 2.6 }),
        k('food', 'plate', { position: [-0.3, 0.77, 0.1], rotation: [0, 0, 0], size: 0.6 }),
        k('food', 'pancakes', { position: [-0.3, 0.79, 0.1], rotation: [0, 0, 0], size: 0.45 }),
        k('food', 'cup-coffee', { position: [0.5, 0.77, 0.1], rotation: [0, 30, 0], size: 0.34 }),
        k('food', 'croissant', { position: [0.1, 0.77, -0.45], rotation: [0, 40, 0], size: 0.34 }),
        k('food', 'orange', { position: [0.75, 0.77, -0.35], rotation: [0, 0, 0], size: 0.18 }),
        k('food', 'honey', { position: [-0.85, 0.77, -0.2], rotation: [0, 0, 0], size: 0.28 }),
        k('food', 'egg-cup', { position: [0.15, 0.77, 0.6], rotation: [0, 0, 0], size: 0.2 }),
      ],
    },
    {
      id: 'bakery-display-tiers',
      name: 'Bakery Display Tiers',
      description: 'Cakes, donuts and pastries on three stepped display stands.',
      category: 'Food & Drink',
      tags: ['bakery', 'cake', 'donut', 'dessert'],
      environment: env({ backgroundType: 'cyclorama', cycloramaColor: '#ffe4e6', lightingPreset: 'product-clean-white' }),
      nodes: [
        prim('Stand Low', 'cylinder', [-1.4, 0.2, 0], [0.9, 0.29, 0.9], { color: '#ffffff', roughness: 0.4, metalness: 0 }),
        prim('Stand Mid', 'cylinder', [0, 0.35, 0], [0.9, 0.5, 0.9], { color: '#fbcfe8', roughness: 0.4, metalness: 0 }),
        prim('Stand High', 'cylinder', [1.4, 0.5, 0], [0.9, 0.71, 0.9], { color: '#ffffff', roughness: 0.4, metalness: 0 }),
        ...softRig({ key: 1.8 }),
      ],
      props: [
        k('food', 'cake-birthday', { position: [-1.4, 0.4, 0], rotation: [0, 0, 0], size: 0.7 }),
        k('food', 'donut-sprinkles', { position: [0, 0.7, 0], rotation: [0, 0, 0], size: 0.5 }),
        k('food', 'cupcake', { position: [1.4, 1.0, 0], rotation: [0, 0, 0], size: 0.45 }),
        k('food', 'muffin', { position: [-0.4, 0.7, 0.45], rotation: [0, 0, 0], size: 0.32 }),
        k('food', 'loaf-baguette', { position: [0.6, 0.7, 0.5], rotation: [0, 70, 0], size: 0.55 }),
      ],
    },
    {
      id: 'sushi-counter',
      name: 'Sushi Counter',
      description: 'Nigiri, maki rolls and chopsticks on a dark slate counter.',
      category: 'Food & Drink',
      tags: ['sushi', 'japanese', 'dark', 'food photography'],
      environment: env({ backgroundType: 'solid', bgColor: '#111418', lightingPreset: 'dramatic-rim' }),
      nodes: [
        prim('Slate Counter', 'box', [0, 0.1, 0], [2.4, 0.16, 1.2], { color: '#1f2933', roughness: 0.55, metalness: 0.1 }),
        ...softRig({ key: 2.0, rim: 1.8 }),
      ],
      props: [
        k('food', 'plate-rectangle', { position: [0, 0.2, 0], rotation: [0, 0, 0], size: 1.1 }),
        k('food', 'sushi-salmon', { position: [-0.3, 0.26, 0], rotation: [0, 0, 0], size: 0.22 }),
        k('food', 'sushi-egg', { position: [0, 0.26, 0.05], rotation: [0, 15, 0], size: 0.22 }),
        k('food', 'maki-salmon', { position: [0.3, 0.26, 0], rotation: [0, 0, 0], size: 0.2 }),
        k('food', 'maki-vegetable', { position: [0.5, 0.26, -0.05], rotation: [0, 0, 0], size: 0.2 }),
        k('food', 'chopstick', { position: [0.1, 0.26, 0.4], rotation: [0, 85, 0], size: 0.5 }),
        k('food', 'soy', { position: [-0.85, 0.2, -0.2], rotation: [0, 0, 0], size: 0.25 }),
      ],
    },

    // ───────────────────────── Outdoors ─────────────────────────
    {
      id: 'forest-clearing',
      name: 'Forest Clearing',
      description: 'Pine and oak trees, mushrooms, rocks and a tent around a log.',
      category: 'Outdoors',
      tags: ['forest', 'nature', 'camping', 'trees'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#dcfce7', bgGradientBottom: '#86efac', lightingPreset: 'golden-hour' }),
      nodes: [prim('Grass Disc', 'cylinder', [0, 0.04, 0], [4.4, 0.08, 4.4], { color: '#65a30d', roughness: 0.95, metalness: 0, clearcoat: 0 }), ...softRig({ key: 1.9 })],
      props: [
        k('nature', 'tree_pineRoundA', { position: [-2, 0, -1.6], rotation: [0, 0, 0], size: 3.2 }),
        k('nature', 'tree_pineRoundB', { position: [-0.6, 0, -2.2], rotation: [0, 40, 0], size: 3.6 }),
        k('nature', 'tree_oak', { position: [1.9, 0, -1.4], rotation: [0, 0, 0], size: 3.2 }),
        k('nature', 'tent_smallOpen', { position: [0.2, 0, -0.5], rotation: [0, 20, 0], size: 1.6 }),
        k('nature', 'log_stack', { position: [-1.5, 0, 0.8], rotation: [0, 30, 0], size: 0.9 }),
        k('nature', 'mushroom_redGroup', { position: [1.2, 0, 0.9], rotation: [0, 0, 0], size: 0.45 }),
        k('nature', 'rock_largeA', { position: [2.2, 0, 0.6], rotation: [0, 0, 0], size: 1.0 }),
        k('nature', 'flower_yellowA', { position: [0.3, 0, 1.4], rotation: [0, 0, 0], size: 0.35 }),
        k('nature', 'flower_purpleA', { position: [-0.4, 0, 1.2], rotation: [0, 0, 0], size: 0.35 }),
        k('nature', 'campfire_logs', { position: [-0.4, 0, 0.1], rotation: [0, 0, 0], size: 0.8 }),
      ],
    },
    {
      id: 'desert-island-palms',
      name: 'Desert Island',
      description: 'Sandy islet with palms, rocks and a canoe under a sunset sky.',
      category: 'Outdoors',
      tags: ['island', 'palm', 'beach', 'sunset'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#fda4af', bgGradientBottom: '#fcd34d', lightingPreset: 'golden-hour' }),
      nodes: [prim('Sand Disc', 'cylinder', [0, 0.05, 0], [3.8, 0.1, 3.8], { color: '#fde68a', roughness: 0.95, metalness: 0, clearcoat: 0 }), ...softRig({ key: 2.0 })],
      props: [
        k('nature', 'tree_palmTall', { position: [-0.9, 0, -0.6], rotation: [0, 0, 0], size: 3.2 }),
        k('nature', 'tree_palmBend', { position: [0.9, 0, -0.3], rotation: [0, 120, 0], size: 2.8 }),
        k('nature', 'canoe', { position: [0.4, 0, 1.2], rotation: [0, 70, 0], size: 1.6 }),
        k('nature', 'rock_largeB', { position: [-1.7, 0, 0.8], rotation: [0, 0, 0], size: 0.9 }),
        k('nature', 'cactus_short', { position: [1.8, 0, 0.5], rotation: [0, 0, 0], size: 0.8 }),
      ],
    },
    {
      id: 'castle-courtyard',
      name: 'Castle Courtyard',
      description: 'Stone towers, wall segments, banners and a siege catapult.',
      category: 'Outdoors',
      tags: ['castle', 'medieval', 'fantasy', 'towers'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#e0f2fe', bgGradientBottom: '#bae6fd' }),
      nodes: [prim('Ground', 'cylinder', [0, 0.04, 0], [4.6, 0.08, 4.6], { color: '#7c9a5b', roughness: 0.95, metalness: 0, clearcoat: 0 }), ...softRig({ key: 1.9 })],
      props: [
        k('castle', 'tower-square', { position: [-1.5, 0, -1.4], rotation: [0, 0, 0], size: 3.0 }),
        k('castle', 'tower-hexagon-base', { position: [1.6, 0, -1.4], rotation: [0, 0, 0], size: 1.6 }),
        k('castle', 'wall-doorway', { position: [0, 0, -1.8], rotation: [0, 0, 0], size: 1.8 }),
        k('castle', 'flag-banner-long', { position: [-1.5, 3.0, -1.4], rotation: [0, 0, 0], size: 1.0 }),
        k('castle', 'siege-catapult', { position: [1.0, 0, 0.9], rotation: [0, -40, 0], size: 1.8 }),
        k('castle', 'tree-large', { position: [-2.2, 0, 0.9], rotation: [0, 0, 0], size: 2.2 }),
        k('castle', 'rocks-large', { position: [-0.6, 0, 1.4], rotation: [0, 0, 0], size: 0.9 }),
      ],
    },

    // ───────────────────────── City, Vehicles & Space ─────────────────────────
    {
      id: 'city-street-block',
      name: 'City Street Block',
      description: 'Commercial buildings, a skyscraper, taxi and sedan on asphalt.',
      category: 'City',
      tags: ['city', 'street', 'buildings', 'urban'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#bfdbfe', bgGradientBottom: '#e2e8f0' }),
      nodes: [prim('Asphalt', 'plane', [0, 0.003, 0], [3, 1, 3], { color: '#475569', roughness: 0.9, metalness: 0, clearcoat: 0 }), ...softRig({ key: 1.9 })],
      props: [
        k('city-commercial', 'building-skyscraper-a', { position: [-2.0, 0, -2.2], rotation: [0, 0, 0], size: 4.2 }),
        k('city-commercial', 'building-a', { position: [-0.2, 0, -2.4], rotation: [0, 0, 0], size: 2.2 }),
        k('city-commercial', 'building-d', { position: [1.8, 0, -2.3], rotation: [0, 0, 0], size: 2.4 }),
        k('car', 'taxi', { position: [-0.8, 0, 0.1], rotation: [0, 90, 0], size: 1.2 }),
        k('car', 'sedan', { position: [1.0, 0, 0.9], rotation: [0, -90, 0], size: 1.2 }),
        k('car', 'cone', { position: [0.2, 0, 1.6], rotation: [0, 0, 0], size: 0.3 }),
      ],
    },
    {
      id: 'suburban-driveway',
      name: 'Suburban Driveway',
      description: 'Family house with fence, driveway, tree and a parked SUV.',
      category: 'City',
      tags: ['suburb', 'house', 'driveway', 'residential'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#e0f2fe', bgGradientBottom: '#dcfce7' }),
      nodes: [prim('Lawn', 'cylinder', [0, 0.04, 0], [4.4, 0.08, 4.4], { color: '#84cc16', roughness: 0.95, metalness: 0, clearcoat: 0 }), ...softRig({ key: 1.9 })],
      props: [
        k('city-suburban', 'building-type-c', { position: [0, 0, -1.2], rotation: [0, 0, 0], size: 2.8 }),
        k('city-suburban', 'driveway-short', { position: [1.1, 0.01, 0.4], rotation: [0, 0, 0], size: 1.4 }),
        k('city-suburban', 'fence', { position: [-1.6, 0, 0.8], rotation: [0, 0, 0], size: 1.2 }),
        k('city-suburban', 'tree-large', { position: [-2.0, 0, -0.6], rotation: [0, 0, 0], size: 2.4 }),
        k('car', 'suv', { position: [1.1, 0, 0.5], rotation: [0, 90, 0], size: 1.3 }),
      ],
    },
    {
      id: 'car-showroom-spotlight',
      name: 'Car Showroom Spotlight',
      description: 'Sports sedan on a reflective turntable disc under dramatic spots.',
      category: 'Vehicles',
      tags: ['car', 'showroom', 'automotive', 'dramatic'],
      environment: env({ backgroundType: 'solid', bgColor: '#0b0f17', lightingPreset: 'dramatic-rim', envIntensity: 0.7 }),
      nodes: [
        prim('Turntable', 'cylinder', [0, 0.05, 0], [2.6, 0.1, 2.6], { color: '#cbd5e1', roughness: 0.15, metalness: 0.9, clearcoat: 0.6 }),
        light('Spot Front', 'spot', [3.2, 4.2, 3.6], [-40, 40, 0], { intensity: 2.8 }),
        light('Spot Rear', 'spot', [-3.2, 4.0, -3.4], [-40, -140, 0], { intensity: 2.2, color: '#93c5fd' }),
        light('Fill', 'point', [0, 2.2, 3.5], [0, 0, 0], { intensity: 0.7, castShadow: false }),
      ],
      props: [k('car', 'sedan-sports', { position: [0, 0.1, 0], rotation: [0, 30, 0], size: 2.6 })],
    },
    {
      id: 'space-outpost',
      name: 'Space Outpost',
      description: 'Hangar, rover, astronaut and a speeder on a rocky moon base.',
      category: 'Vehicles',
      tags: ['space', 'sci-fi', 'outpost', 'rover'],
      environment: env({ backgroundType: 'gradient', bgGradientTop: '#020617', bgGradientBottom: '#1e1b4b', lightingPreset: 'dark-moody', envIntensity: 0.5 }),
      nodes: [prim('Moon Surface', 'cylinder', [0, 0.04, 0], [4.6, 0.08, 4.6], { color: '#94a3b8', roughness: 0.98, metalness: 0, clearcoat: 0 }), ...softRig({ key: 2.1, fillColor: '#a5b4fc', rim: 1.8 })],
      props: [
        k('space', 'hangar_largeA', { position: [-0.4, 0, -1.4], rotation: [0, 0, 0], size: 3.0 }),
        k('space', 'rover', { position: [1.6, 0, 0.5], rotation: [0, -35, 0], size: 1.3 }),
        k('space', 'astronautA', { position: [0.3, 0, 1.2], rotation: [0, 20, 0], size: 0.9 }),
        k('space', 'craft_speederA', { position: [-1.8, 0, 0.9], rotation: [0, 50, 0], size: 1.4 }),
        k('space', 'rocks_smallA', { position: [2.1, 0, -1.0], rotation: [0, 0, 0], size: 0.7 }),
        k('space', 'satelliteDish', { position: [-2.2, 0, -0.6], rotation: [0, 30, 0], size: 1.2 }),
      ],
    },
  ];
}
