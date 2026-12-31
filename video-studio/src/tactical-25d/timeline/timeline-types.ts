/**
 * Shared type definitions for the 2.5D tactical timeline evaluator.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type {
  DomainArrowAnnotation,
  DomainCalloutPhase,
} from '@/lib/types/tactical/domain-entities';
import type {
  DomainSlide,
  DomainTacticalPhase,
  FocusBadgeBehavior,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import type { FocusBadgeSlot25D } from '../focus-badge-layout';
import type { ArrowStyleKind25D, ManMarkGeometry25D } from '../geometry';
import type { Camera25DState, PitchLayout25D } from '../projection';

export interface Evaluate25DFrameParams {
  readonly phase: DomainTacticalPhase;
  readonly timeSec: number;
  readonly totalSec: number;
  readonly width: number;
  readonly height: number;
  readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
  readonly autoSlideLabelCard: boolean;
  readonly teamVisibility: 'both' | 'home' | 'away';
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}

export interface ResolvedBlockBox25D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly label?: string;
  readonly opacity: number;
}

export interface ResolvedLineGroup25D {
  readonly id: string;
  readonly playerIds: readonly string[];
  readonly pathD: string;
  readonly opacity: number;
}

export interface ResolvedAreaZone25D {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly rotation: number;
  readonly variant: 'danger' | 'exploited';
  readonly opacity: number;
}

export interface ResolvedManMark25D {
  readonly id: string;
  readonly geometry: ManMarkGeometry25D;
  readonly opacity: number;
}

export interface ResolvedMotionTrail25D {
  readonly id: string;
  readonly playerId: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly d: string;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly color: string;
  readonly opacity: number;
}

export interface ResolvedArrow25D {
  readonly id: string;
  readonly arrowType: DomainArrowAnnotation['arrowType'];
  readonly styleKind: ArrowStyleKind25D;
  readonly d: string;
  readonly headX: number;
  readonly headY: number;
  readonly headAngleDeg: number;
  readonly dashArray: string | undefined;
  readonly dashOffset?: number;
  readonly flowDash?: boolean;
  readonly useGlow: boolean;
  readonly color?: string;
  readonly isLofted: boolean;
  readonly progress: number;
  readonly opacity: number;
}

export interface ResolvedLoftedArrow25D {
  readonly id: string;
  readonly d: string;
  readonly startX: number;
  readonly startY: number;
  readonly headX: number;
  readonly headY: number;
  readonly headAngleDeg: number;
  readonly color?: string;
  readonly progress: number;
  readonly opacity: number;
}

export interface ResolvedPlayerPin25D {
  readonly id: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly shirtNo?: string;
  readonly name?: string;
  readonly position?: string;
  readonly pitchX: number;
  readonly pitchY: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly depthScale: number;
  readonly highlightRing: boolean;
  readonly focusBadgeLabel?: string;
  readonly focusBadgeOpacity?: number;
  readonly opacity: number;
}

export interface ResolvedBall25D {
  readonly pitchX: number;
  readonly pitchY: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly depthScale: number;
  readonly sizeScale: number;
  readonly loftHeightPx: number;
  readonly loftNormalized: number;
  readonly spinAngleDeg: number;
  readonly landingScreenX?: number;
  readonly landingScreenY?: number;
}

export interface ResolvedBeatProgress25D {
  readonly totalBeats: number;
  readonly activeBeatIndex: number;
  readonly activeBeatProgress: number;
}

export interface ResolvedCallout25D {
  readonly id: string;
  readonly lines: readonly string[];
  readonly phase: DomainCalloutPhase;
  readonly screenX: number;
  readonly screenY: number;
  readonly slideUpOffsetPx: number;
  readonly targetScreenX?: number;
  readonly targetScreenY?: number;
  readonly targetPlayerId?: string;
  readonly targetRing: boolean;
  readonly opacity: number;
}

export interface FocusBadgeOpacityParams {
  readonly behavior: FocusBadgeBehavior;
  readonly isMoveBeat: boolean;
  readonly isPaused: boolean;
  readonly elapsedMoveSec: number;
  readonly elapsedPauseSec: number;
}

export interface Evaluated25DFrame {
  readonly timeSec: number;
  readonly layout: PitchLayout25D;
  readonly camera: Camera25DState;
  readonly cssPitchTransform: string;
  readonly ringRotationDeg: number;
  readonly heatPulseScale: number;
  readonly blockBoxes: readonly ResolvedBlockBox25D[];
  readonly lineGroups: readonly ResolvedLineGroup25D[];
  readonly areaZones: readonly ResolvedAreaZone25D[];
  readonly manMarks: readonly ResolvedManMark25D[];
  readonly arrows: readonly ResolvedArrow25D[];
  readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
  readonly motionTrails: readonly ResolvedMotionTrail25D[];
  readonly players: readonly ResolvedPlayerPin25D[];
  readonly ball: ResolvedBall25D | null;
  readonly callouts: readonly ResolvedCallout25D[];
  readonly beatProgress: ResolvedBeatProgress25D;
  readonly focusBadgeOpacity: number;
  readonly preferredBadgeSlots: ReadonlyMap<string, FocusBadgeSlot25D>;
}

export interface SlideSpan {
  readonly slideIndex: number;
  readonly slide: DomainSlide;
  readonly startSec: number;
  readonly endSec: number;
  readonly preMoveSec: number;
  readonly transitionSec: number;
}

export interface MergedItem<T> {
  readonly id: string;
  readonly item: T;
  readonly startSec: number;
  readonly endSec: number;
  readonly preMoveSec: number;
  readonly transitionSec: number;
  readonly ballLofted?: boolean;
  readonly firstSlideIndex: number;
  lastSlideIndex: number;
}
