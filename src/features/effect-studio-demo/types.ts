export type DemoObjectKind = 'ally' | 'enemy' | 'ball' | 'arrow' | 'zone';
export type DemoEffectType =
  | 'ripple'
  | 'highlight'
  | 'arrow-grow'
  | 'zone-pulse';

export interface EffectConfig {
  color: string;
  scale: number;
  blink: boolean;
  opacity: number;
}

export interface DemoObject {
  id: string;
  label: string;
  kind: DemoObjectKind;
  x: number;
  y: number;
  endX?: number;
  endY?: number;
  width?: number;
  height?: number;
}

export interface DemoSlide {
  id: string;
  title: string;
  durationSec: number;
  objects: DemoObject[];
}

export interface DemoEffectItem {
  id: string;
  targetObjectId: string;
  targetLabel: string;
  slideId: string;
  type: DemoEffectType;
  startSec: number;
  endSec: number;
  config: EffectConfig;
}
