import { optaToPitchCoords } from '@/lib/opta-pitch-coords';
import type { EventRow } from '@/types';

export const PITCH_WIDTH = 600;
export const PITCH_HEIGHT = 390;
export const DEFAULT_HIT_RADIUS = 8;

export type PitchEventKind = 'arrow' | 'goal' | 'shot' | 'point';

export interface PitchDrawItem {
  id: string;
  kind: PitchEventKind;
  startX: number;
  startY: number;
  endX: number | null;
  endY: number | null;
  isHome: boolean;
  outcome: boolean;
}

export function buildPitchDrawItems(
  events: readonly EventRow[],
  homeTeamId: number,
  selectedTeam: string,
): PitchDrawItem[] {
  return events.map((event) => {
    const isHome = event.team_id === homeTeamId;
    const flip = selectedTeam === 'all' && !isHome;
    const start = optaToPitchCoords(
      event.x,
      event.y,
      PITCH_WIDTH,
      PITCH_HEIGHT,
      flip,
    );
    const hasEnd =
      event.end_x !== null &&
      event.end_y !== null &&
      (event.end_x !== event.x || event.end_y !== event.y);

    if (hasEnd && event.end_x !== null && event.end_y !== null) {
      const end = optaToPitchCoords(
        event.end_x,
        event.end_y,
        PITCH_WIDTH,
        PITCH_HEIGHT,
        flip,
      );
      return {
        id: String(event.id),
        kind: 'arrow',
        startX: start.x,
        startY: start.y,
        endX: end.x,
        endY: end.y,
        isHome,
        outcome: Boolean(event.outcome),
      };
    }

    const kind: PitchEventKind = event.is_goal
      ? 'goal'
      : event.is_shot
        ? 'shot'
        : 'point';
    return {
      id: String(event.id),
      kind,
      startX: start.x,
      startY: start.y,
      endX: null,
      endY: null,
      isHome,
      outcome: Boolean(event.outcome),
    };
  });
}

function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function isItemHit(
  item: PitchDrawItem,
  pitchX: number,
  pitchY: number,
  hitRadius: number,
): boolean {
  if (item.kind === 'arrow' && item.endX !== null && item.endY !== null) {
    return (
      distanceToSegment(
        pitchX,
        pitchY,
        item.startX,
        item.startY,
        item.endX,
        item.endY,
      ) <= hitRadius
    );
  }

  const baseRadius = item.kind === 'goal' ? 7 : item.kind === 'shot' ? 5 : 4;
  const threshold = Math.max(baseRadius + 3, hitRadius);
  return Math.hypot(pitchX - item.startX, pitchY - item.startY) <= threshold;
}

export function hitTestPitchEvent(
  items: readonly PitchDrawItem[],
  pitchX: number,
  pitchY: number,
  hitRadius = DEFAULT_HIT_RADIUS,
  selectedEventId: string | null = null,
): string | null {
  if (selectedEventId !== null) {
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      if (item.id === selectedEventId) {
        if (isItemHit(item, pitchX, pitchY, hitRadius)) {
          return item.id;
        }
        break;
      }
    }
  }

  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item.id === selectedEventId) {
      continue;
    }
    if (isItemHit(item, pitchX, pitchY, hitRadius)) {
      return item.id;
    }
  }

  return null;
}

function drawPitchMarkings(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#132A1C';
  ctx.fillRect(0, 0, PITCH_WIDTH, PITCH_HEIGHT);

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.5;

  ctx.strokeRect(10, 10, PITCH_WIDTH - 20, PITCH_HEIGHT - 20);
  ctx.beginPath();
  ctx.moveTo(PITCH_WIDTH / 2, 10);
  ctx.lineTo(PITCH_WIDTH / 2, PITCH_HEIGHT - 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_WIDTH / 2, PITCH_HEIGHT / 2, 52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_WIDTH / 2, PITCH_HEIGHT / 2, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeRect(10, 78, 96, 234);
  ctx.strokeRect(10, 138, 32, 114);
  ctx.beginPath();
  ctx.arc(72, PITCH_HEIGHT / 2, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeRect(PITCH_WIDTH - 106, 78, 96, 234);
  ctx.strokeRect(PITCH_WIDTH - 42, 138, 32, 114);
  ctx.beginPath();
  ctx.arc(PITCH_WIDTH - 72, PITCH_HEIGHT / 2, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPitchItem(
  ctx: CanvasRenderingContext2D,
  item: PitchDrawItem,
  isSelected: boolean,
): void {
  const teamColor = item.isHome ? '#3B82F6' : '#10B981';
  const strokeColor = isSelected ? '#FFFFFF' : teamColor;
  const opacity = isSelected ? 1 : item.outcome ? 0.9 : 0.45;

  ctx.save();
  ctx.globalAlpha = opacity;

  if (item.kind === 'arrow' && item.endX !== null && item.endY !== null) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = isSelected ? 2.5 : 1.6;
    ctx.setLineDash(item.outcome ? [] : [3, 2]);
    ctx.beginPath();
    ctx.moveTo(item.startX, item.startY);
    ctx.lineTo(item.endX, item.endY);
    ctx.stroke();

    // 矢じり三角形
    const angle = Math.atan2(item.endY - item.startY, item.endX - item.startX);
    const headLen = isSelected ? 8 : 6.5;
    const headAngle = Math.PI / 6;
    ctx.setLineDash([]);
    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.moveTo(item.endX, item.endY);
    ctx.lineTo(
      item.endX - headLen * Math.cos(angle - headAngle),
      item.endY - headLen * Math.sin(angle - headAngle),
    );
    ctx.lineTo(
      item.endX - headLen * Math.cos(angle + headAngle),
      item.endY - headLen * Math.sin(angle + headAngle),
    );
    ctx.closePath();
    ctx.fill();

    // 始点円
    ctx.beginPath();
    ctx.arc(item.startX, item.startY, isSelected ? 4.5 : 3, 0, Math.PI * 2);
    ctx.fillStyle = teamColor;
    ctx.fill();
    if (isSelected) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
    return;
  }

  if (item.kind === 'goal') {
    ctx.beginPath();
    ctx.arc(item.startX, item.startY, isSelected ? 9 : 7, 0, Math.PI * 2);
    ctx.strokeStyle = isSelected ? '#FFFFFF' : '#FACC15';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(item.startX, item.startY, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#FACC15';
    ctx.fill();
    ctx.restore();
    return;
  }

  if (item.kind === 'shot') {
    ctx.beginPath();
    ctx.arc(item.startX, item.startY, isSelected ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fillStyle = '#FF8100';
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#FFFFFF' : teamColor;
    ctx.lineWidth = isSelected ? 2 : 1.2;
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.arc(item.startX, item.startY, isSelected ? 5.5 : 4, 0, Math.PI * 2);
  ctx.fillStyle = teamColor;
  ctx.fill();
  ctx.strokeStyle = isSelected ? '#FFFFFF' : '#0F172A';
  ctx.lineWidth = isSelected ? 2 : 1.2;
  ctx.setLineDash(item.outcome ? [] : [3, 2]);
  ctx.stroke();
  ctx.restore();
}

export function drawPitchCanvas(
  ctx: CanvasRenderingContext2D,
  items: readonly PitchDrawItem[],
  selectedEventId: string | null,
): void {
  drawPitchMarkings(ctx);

  let selectedItem: PitchDrawItem | null = null;
  for (const item of items) {
    if (selectedEventId !== null && item.id === selectedEventId) {
      selectedItem = item;
      continue;
    }
    drawPitchItem(ctx, item, false);
  }

  if (selectedItem !== null) {
    drawPitchItem(ctx, selectedItem, true);
  }
}
