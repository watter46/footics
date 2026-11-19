import type {
  DemoEffectItem,
  DemoEffectType,
  DemoObjectKind,
  DemoSlide,
  EffectConfig,
} from './types';

export const DEFAULT_EFFECT_CONFIG: EffectConfig = {
  color: '#facc15',
  scale: 1,
  blink: false,
  opacity: 1,
};

export const EFFECT_TYPE_LABELS: Record<DemoEffectType, string> = {
  ripple: '波紋',
  highlight: 'ハイライト',
  'arrow-grow': '伸長',
  'zone-pulse': 'パルス',
};

export const ALLOWED_EFFECT_TYPES_BY_KIND: Record<
  DemoObjectKind,
  readonly DemoEffectType[]
> = {
  ally: ['ripple', 'highlight'],
  enemy: ['ripple', 'highlight'],
  ball: ['ripple', 'highlight'],
  arrow: ['arrow-grow', 'highlight'],
  zone: ['zone-pulse', 'highlight'],
};

export const INITIAL_SLIDES: DemoSlide[] = [
  {
    id: 'slide-1',
    title: '1. ビルドアップ開始',
    durationSec: 3,
    objects: [
      {
        id: 'ally-1',
        label: '味方 #6 (アンカー)',
        kind: 'ally',
        x: 28,
        y: 50,
      },
      {
        id: 'ally-2',
        label: '味方 #8 (IH)',
        kind: 'ally',
        x: 45,
        y: 32,
      },
      {
        id: 'ally-3',
        label: '味方 #11 (WG)',
        kind: 'ally',
        x: 62,
        y: 18,
      },
      {
        id: 'enemy-1',
        label: '敵 #9 (CF)',
        kind: 'enemy',
        x: 40,
        y: 48,
      },
      {
        id: 'enemy-2',
        label: '敵 #4 (CB)',
        kind: 'enemy',
        x: 68,
        y: 35,
      },
      {
        id: 'ball-1',
        label: 'ボール',
        kind: 'ball',
        x: 30,
        y: 50,
      },
      {
        id: 'arrow-1',
        label: 'パスコース',
        kind: 'arrow',
        x: 30,
        y: 50,
        endX: 45,
        endY: 32,
      },
      {
        id: 'zone-1',
        label: 'ハーフスペース',
        kind: 'zone',
        x: 52,
        y: 22,
        width: 18,
        height: 22,
      },
    ],
  },
  {
    id: 'slide-2',
    title: '2. ハーフスペース侵入',
    durationSec: 3,
    objects: [
      {
        id: 'ally-1',
        label: '味方 #6 (アンカー)',
        kind: 'ally',
        x: 36,
        y: 48,
      },
      {
        id: 'ally-2',
        label: '味方 #8 (IH)',
        kind: 'ally',
        x: 58,
        y: 28,
      },
      {
        id: 'ally-3',
        label: '味方 #11 (WG)',
        kind: 'ally',
        x: 74,
        y: 14,
      },
      {
        id: 'enemy-1',
        label: '敵 #9 (CF)',
        kind: 'enemy',
        x: 46,
        y: 44,
      },
      {
        id: 'enemy-2',
        label: '敵 #4 (CB)',
        kind: 'enemy',
        x: 72,
        y: 32,
      },
      {
        id: 'ball-1',
        label: 'ボール',
        kind: 'ball',
        x: 58,
        y: 28,
      },
      {
        id: 'arrow-1',
        label: 'スルーパス',
        kind: 'arrow',
        x: 58,
        y: 28,
        endX: 78,
        endY: 22,
      },
      {
        id: 'zone-1',
        label: 'ポケット',
        kind: 'zone',
        x: 68,
        y: 18,
        width: 18,
        height: 22,
      },
    ],
  },
  {
    id: 'slide-3',
    title: '3. フィニッシュ局面',
    durationSec: 3,
    objects: [
      {
        id: 'ally-1',
        label: '味方 #6 (アンカー)',
        kind: 'ally',
        x: 48,
        y: 50,
      },
      {
        id: 'ally-2',
        label: '味方 #8 (IH)',
        kind: 'ally',
        x: 76,
        y: 30,
      },
      {
        id: 'ally-3',
        label: '味方 #11 (WG)',
        kind: 'ally',
        x: 84,
        y: 24,
      },
      {
        id: 'enemy-1',
        label: '敵 #9 (CF)',
        kind: 'enemy',
        x: 55,
        y: 48,
      },
      {
        id: 'enemy-2',
        label: '敵 #4 (CB)',
        kind: 'enemy',
        x: 82,
        y: 40,
      },
      {
        id: 'ball-1',
        label: 'ボール',
        kind: 'ball',
        x: 84,
        y: 24,
      },
      {
        id: 'arrow-1',
        label: 'シュートコース',
        kind: 'arrow',
        x: 84,
        y: 24,
        endX: 94,
        endY: 48,
      },
      {
        id: 'zone-1',
        label: 'ペナルティエリア',
        kind: 'zone',
        x: 78,
        y: 26,
        width: 16,
        height: 48,
      },
    ],
  },
];

export const INITIAL_EFFECTS: DemoEffectItem[] = [
  {
    id: 'effect-1',
    targetObjectId: 'ally-1',
    targetLabel: '味方 #6 (アンカー)',
    slideId: 'slide-1',
    type: 'ripple',
    startSec: 0,
    endSec: 3,
    config: { ...DEFAULT_EFFECT_CONFIG },
  },
  {
    id: 'effect-2',
    targetObjectId: 'arrow-1',
    targetLabel: 'パスコース',
    slideId: 'slide-1',
    type: 'arrow-grow',
    startSec: 0,
    endSec: 3,
    config: { ...DEFAULT_EFFECT_CONFIG },
  },
];
