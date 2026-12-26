/**
 * Exact hex values extracted from official @radix-ui/colors@3.0.0.
 * Do not modify hex values manually or mix external color scales.
 */

export const COLOR_KEYS = Object.freeze([
  'blue',
  'indigo',
  'violet',
  'crimson',
  'amber',
  'grass',
  'teal',
  'bronze'
]);

export const NEUTRAL_SCALE = 'slate';

export const RADIX_SCALES = Object.freeze({
  slate: Object.freeze({
    light: Object.freeze({
      1: '#fcfcfd', 2: '#f9f9fb', 3: '#f0f0f3', 4: '#e8e8ec',
      5: '#e0e1e6', 6: '#d9d9e0', 7: '#cdced6', 8: '#b9bbc6',
      9: '#8b8d98', 10: '#80838d', 11: '#60646c', 12: '#1c2024'
    }),
    dark: Object.freeze({
      1: '#111113', 2: '#18191b', 3: '#212225', 4: '#272a2d',
      5: '#2e3135', 6: '#363a3f', 7: '#43484e', 8: '#5a6169',
      9: '#696e77', 10: '#777b84', 11: '#b0b4ba', 12: '#edeef0'
    })
  }),
  blue: Object.freeze({
    light: Object.freeze({
      1: '#fbfdff', 2: '#f4faff', 3: '#e6f4fe', 4: '#d5efff',
      5: '#c2e5ff', 6: '#acd8fc', 7: '#8ec8f6', 8: '#5eb1ef',
      9: '#0090ff', 10: '#0588f0', 11: '#0d74ce', 12: '#113264'
    }),
    dark: Object.freeze({
      1: '#0d1520', 2: '#111927', 3: '#0d2847', 4: '#003362',
      5: '#004074', 6: '#104d87', 7: '#205d9e', 8: '#2870bd',
      9: '#0090ff', 10: '#3b9eff', 11: '#70b8ff', 12: '#c2e6ff'
    })
  }),
  indigo: Object.freeze({
    light: Object.freeze({
      1: '#fdfdfe', 2: '#f7f9ff', 3: '#edf2fe', 4: '#e1e9ff',
      5: '#d2deff', 6: '#c1d0ff', 7: '#abbdf9', 8: '#8da4ef',
      9: '#3e63dd', 10: '#3358d4', 11: '#3a5bc7', 12: '#1f2d5c'
    }),
    dark: Object.freeze({
      1: '#11131f', 2: '#141726', 3: '#182449', 4: '#1d2e62',
      5: '#253974', 6: '#304384', 7: '#3a4f97', 8: '#435db1',
      9: '#3e63dd', 10: '#5472e4', 11: '#9eb1ff', 12: '#d6e1ff'
    })
  }),
  violet: Object.freeze({
    light: Object.freeze({
      1: '#fdfcfe', 2: '#faf8ff', 3: '#f4f0fe', 4: '#ebe4ff',
      5: '#e1d9ff', 6: '#d4cafe', 7: '#c2b5f5', 8: '#aa99ec',
      9: '#6e56cf', 10: '#654dc4', 11: '#6550b9', 12: '#2f265f'
    }),
    dark: Object.freeze({
      1: '#14121f', 2: '#1b1525', 3: '#291f43', 4: '#33255b',
      5: '#3c2e69', 6: '#473876', 7: '#56468b', 8: '#6958ad',
      9: '#6e56cf', 10: '#7d66d9', 11: '#baa7ff', 12: '#e2ddfe'
    })
  }),
  crimson: Object.freeze({
    light: Object.freeze({
      1: '#fffcfd', 2: '#fef7f9', 3: '#ffe9f0', 4: '#fedce7',
      5: '#facedd', 6: '#f3bed1', 7: '#eaacc3', 8: '#e093b2',
      9: '#e93d82', 10: '#df3478', 11: '#cb1d63', 12: '#621639'
    }),
    dark: Object.freeze({
      1: '#191114', 2: '#201318', 3: '#381525', 4: '#4d122f',
      5: '#5c1839', 6: '#6d2545', 7: '#873356', 8: '#b0436e',
      9: '#e93d82', 10: '#ee518a', 11: '#ff92ad', 12: '#fdd3e8'
    })
  }),
  amber: Object.freeze({
    light: Object.freeze({
      1: '#fefdfb', 2: '#fefbe9', 3: '#fff7c2', 4: '#ffee9c',
      5: '#fbe577', 6: '#f3d673', 7: '#e9c162', 8: '#e2a336',
      9: '#ffc53d', 10: '#ffba18', 11: '#ab6400', 12: '#4f3422'
    }),
    dark: Object.freeze({
      1: '#16120c', 2: '#1d180f', 3: '#302008', 4: '#3f2700',
      5: '#4d3000', 6: '#5c3d05', 7: '#714f19', 8: '#8f6424',
      9: '#ffc53d', 10: '#ffd60a', 11: '#ffca16', 12: '#ffe7b3'
    })
  }),
  grass: Object.freeze({
    light: Object.freeze({
      1: '#fbfefb', 2: '#f5fbf5', 3: '#e9f6e9', 4: '#daf1db',
      5: '#c9e8ca', 6: '#b2ddb5', 7: '#94ce9a', 8: '#65ba74',
      9: '#46a758', 10: '#3e9b4f', 11: '#2a7e3b', 12: '#203c25'
    }),
    dark: Object.freeze({
      1: '#0e1511', 2: '#141a15', 3: '#1b2a1e', 4: '#1d3a24',
      5: '#25482d', 6: '#2d5736', 7: '#366740', 8: '#3e7949',
      9: '#46a758', 10: '#53b365', 11: '#71d083', 12: '#c2f0c2'
    })
  }),
  teal: Object.freeze({
    light: Object.freeze({
      1: '#fafefd', 2: '#f3fbf9', 3: '#e0f8f3', 4: '#ccf3ea',
      5: '#b8eae0', 6: '#a1ded2', 7: '#83cdc1', 8: '#53b9ab',
      9: '#12a594', 10: '#0d9b8a', 11: '#008573', 12: '#0d3d38'
    }),
    dark: Object.freeze({
      1: '#0d1514', 2: '#111c1b', 3: '#0d2d2a', 4: '#023b37',
      5: '#084843', 6: '#145750', 7: '#1c6961', 8: '#207e73',
      9: '#12a594', 10: '#0eb39e', 11: '#0bd8b6', 12: '#adf0dd'
    })
  }),
  bronze: Object.freeze({
    light: Object.freeze({
      1: '#fdfcfc', 2: '#fdf7f5', 3: '#f6edea', 4: '#efe4df',
      5: '#e7d9d3', 6: '#dfcdc5', 7: '#d3bcb3', 8: '#c2a499',
      9: '#a18072', 10: '#957468', 11: '#7d5e54', 12: '#43302b'
    }),
    dark: Object.freeze({
      1: '#141110', 2: '#1c1917', 3: '#262220', 4: '#302a27',
      5: '#3b3330', 6: '#493e3a', 7: '#5a4c47', 8: '#6f5f58',
      9: '#a18072', 10: '#ae8c7e', 11: '#d4b3a5', 12: '#ede0d9'
    })
  })
});

export function isValidColorKey(value) {
  return value === 'none' || value === null || COLOR_KEYS.includes(value);
}

/**
 * Deterministic FNV-1a 32-bit hash mapping immutable projectId to a soft Radix scale.
 * Returns '' for standalone/internal projects so they stay visually neutral.
 */
export function getAutoProjectColor(projectId) {
  const raw = String(projectId || '').trim();
  if (!raw || raw === 'outside-of-project' || raw === 'default-cli-project') {
    return '';
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return COLOR_KEYS[hash % COLOR_KEYS.length];
}

export function resolveEffectiveProjectColor(projectId, config) {
  const entry = config?.projects?.[projectId];
  if (entry?.color === 'none') return '';
  if (entry?.color && COLOR_KEYS.includes(entry.color)) return entry.color;
  if (config?.autoProjectColors !== false) return getAutoProjectColor(projectId);
  return '';
}

export function getColorTokens(colorKey, isDark = false) {
  const key = COLOR_KEYS.includes(colorKey) ? colorKey : NEUTRAL_SCALE;
  const mode = isDark ? 'dark' : 'light';
  const s = RADIX_SCALES[key][mode];
  return {
    surface: s[3],
    surfaceHover: s[4],
    border: s[6],
    accent: s[9],
    text: s[11],
    textStrong: s[12]
  };
}

export function serializePaletteForClient() {
  return JSON.stringify({ colorKeys: COLOR_KEYS, scales: RADIX_SCALES });
}
