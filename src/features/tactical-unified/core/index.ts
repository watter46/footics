/**
 * pure canvas core
 * Level 1〜2 共通描画基盤
 */

export {
  BackgroundImageLayer,
  type BackgroundImageLayerProps,
} from './components/BackgroundImageLayer';
export {
  BillboardObjectLayer,
  type BillboardObjectLayerProps,
} from './components/BillboardObjectLayer';
export { CanvasStageContainer } from './components/CanvasStageContainer';
export {
  CanvasToast,
  type CanvasToastProps,
  type UseCanvasToastReturn,
  useCanvasToast,
} from './components/CanvasToast';
export {
  CoreDrawingToolbar,
  type CoreDrawingToolbarProps,
} from './components/CoreDrawingToolbar';
export {
  CanvasDisplayStage,
  type CanvasDisplayStageProps,
} from './components/canvas-display-stage';
export {
  CanvasStage,
  type CanvasStageInteraction,
  type CanvasStageViewProps,
} from './components/canvas-stage';
export {
  HtmlObjectOptionsOverlay,
  type HtmlObjectOptionsOverlayProps,
} from './components/html-object-options-overlay';
export {
  ConnectLineHud,
  type ConnectLineHudProps,
  type HudOffsetRect,
  type HudTarget,
  resolveHudTarget,
} from './components/hud';
export {
  InteractionPreviewLayer,
  type InteractionPreviewLayerProps,
} from './components/InteractionPreviewLayer';
export {
  OBJECT_OPTIONS_RENDERERS,
  ObjectOptions,
  type ObjectOptionsProps,
  registerObjectOptionsRenderer,
} from './components/object-options';
export {
  PitchGroundLayer,
  type PitchGroundLayerProps,
} from './components/PitchGroundLayer';
export {
  PitchInlineTextEditor,
  type PitchInlineTextEditorProps,
} from './components/PitchInlineTextEditor';
export {
  PlayerConnectLines,
  type PlayerConnectLinesProps,
} from './components/PlayerConnectLines';
export * from './components/toolbar';
export {
  type PlayerPhotoMap,
  PlayerPhotoProvider,
  usePlayerPhotoContext,
  usePlayerPhotoImage,
} from './hooks/player-photo-context';
export {
  type UseCanvasExportOptions,
  useCanvasExport,
} from './hooks/use-canvas-export';
export {
  type UseCanvasZoomPanOptions,
  useCanvasZoomPan,
} from './hooks/use-canvas-zoom-pan';
export type {
  CanvasCapabilities,
  CanvasCoreHandle,
  CanvasStageProps,
  DrawingPreviewState,
  SelectedObject,
  SelectedObjectKind,
} from './types';
export {
  clampNorm,
  clampNormPoint,
  DEFAULT_PITCH_PERSPECTIVE,
  getPitchAndNormPos,
  getStagePitchAndNormPos,
  normToPitch,
  normToPx,
  normToScreen,
  type PitchRectBounds,
  type PitchRectSize,
  type PitchTransformState,
  type Point2D,
  pitchToNorm,
  pitchToScreen,
  pitchToStage,
  pxToNorm,
  screenToPitch,
  stageToPitch,
} from './utils/canvas-coordinates';
export {
  applyPitchTransformToGroups,
  calculateExportCropRect,
  calculatePitchRect,
  calculatePitchTransform,
  DEFAULT_PITCH_TRANSFORM_ORIGIN,
  type ExportCropRect,
  type ExportCropRectOptions,
  getCssPitchTransform,
  type PitchTransformValues,
} from './utils/canvas-pitch-transform-helper';
export {
  type ArrowNodeEntry,
  type CanvasNodesRegistry,
  type ConnectLineNodeEntry,
  createCanvasNodesRegistry,
  type TrajectoryArrowNodeEntry,
} from './utils/canvas-registry';
export {
  distToSegment,
  getPointerCoordinates,
  isPointInPolygon,
  resolveBoundaryBoxPixelRect,
} from './utils/geometry';
export {
  calculateVirtualCanvasRect,
  type VirtualCanvasRect,
} from './utils/virtual-canvas-rect';
