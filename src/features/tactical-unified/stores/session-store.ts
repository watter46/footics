import { createStore, type StoreApi } from 'zustand';
import type { DrawingPreviewInput } from '@/lib/tactical/compiler/scene-graph-dto';
import {
  type BoardInputMode,
  DEFAULT_SESSION_UI_STATE,
  type DomainTacticalClipboard,
  type DrawingTool,
  type ExportTarget,
  type MarkerMode,
  type MarkerOptionTab,
  type RightPanelTab,
  type SaveStatus,
  type SelectedObject,
  type SessionUiState,
  type TeamVisibility,
  type WorkspaceMode,
} from './session-ui-state';
import {
  CLEARED_SELECTION,
  layoutPreviewTransition,
  selectObjectsTransition,
  selectObjectTransition,
  transitionWorkspaceMode,
} from './session-ui-transitions';

export interface SessionStoreState extends SessionUiState {
  readonly activePhaseId: string;
  readonly activeSlideId: string;
  readonly drawingPreview: DrawingPreviewInput | null;

  readonly setActivePhaseId: (phaseId: string) => void;
  readonly setActiveSlideId: (slideId: string) => void;
  readonly setDrawingPreview: (preview: DrawingPreviewInput | null) => void;
  readonly resetSession: (init?: Partial<SessionStoreState>) => void;

  readonly setActiveTool: (tool: DrawingTool) => void;
  readonly setContinuousDrawing: (val: boolean) => void;
  readonly toggleContinuousDrawing: () => void;
  readonly setColor: (color: string) => void;
  readonly setCustomColor: (color: string) => void;
  readonly setStrokeWidth: (width: number) => void;
  readonly setFontSize: (size: number) => void;
  readonly setMarkerMode: (mode: MarkerMode) => void;
  readonly setIsDragging: (dragging: boolean) => void;
  readonly setIsObjectOptionsOpen: (open: boolean) => void;
  readonly setConnectingPlayerId: (id: string | null) => void;
  readonly setActiveMarkerOptionTab: (tab: MarkerOptionTab | null) => void;
  readonly setTeamVisibility: (visibility: TeamVisibility) => void;
  readonly setClipboard: (clipboard: DomainTacticalClipboard | null) => void;

  readonly selectObject: (obj: SelectedObject | null, multi?: boolean) => void;
  readonly selectObjects: (
    objects: readonly SelectedObject[],
    multi?: boolean,
  ) => void;
  readonly clearSelection: () => void;

  readonly setWorkspaceMode: (mode: WorkspaceMode) => void;
  readonly toggleWorkspaceMode: () => void;
  readonly setBoardInputMode: (mode: BoardInputMode) => void;
  readonly toggleBoardInputMode: () => void;
  readonly toggleSidebar: () => void;
  readonly setSidebarOpen: (open: boolean) => void;
  readonly setInspectorOpen: (open: boolean) => void;
  readonly setRightPanelTab: (tab: RightPanelTab) => void;
  readonly toggleRightPanel: () => void;
  readonly setRightPanelOpen: (open: boolean) => void;
  readonly toggleLayoutPreview: () => void;
  readonly setLayoutPreviewOpen: (open: boolean) => void;
  readonly openExportModal: (target?: ExportTarget) => void;
  readonly closeExportModal: () => void;
  readonly openProjectManagerModal: () => void;
  readonly closeProjectManagerModal: () => void;
  readonly setSaveStatus: (status: SaveStatus) => void;
  readonly setLastSavedAt: (timestamp: number | null) => void;
  readonly setIsExporting: (exporting: boolean) => void;
  readonly setStageAspect: (aspect: number | null) => void;
}

export type SessionStore = StoreApi<SessionStoreState>;

export type CreateSessionStoreOptions = Partial<SessionUiState> & {
  activePhaseId?: string;
  activeSlideId?: string;
  drawingPreview?: DrawingPreviewInput | null;
};

export function createSessionStore(
  initial?: CreateSessionStoreOptions,
): SessionStore {
  const { activePhaseId, activeSlideId, drawingPreview, ...initialUi } =
    initial ?? {};

  return createStore<SessionStoreState>((set) => ({
    ...DEFAULT_SESSION_UI_STATE,
    ...initialUi,
    activePhaseId: activePhaseId ?? '',
    activeSlideId: activeSlideId ?? '',
    drawingPreview: drawingPreview ?? null,

    setActivePhaseId: (phaseId: string) => set({ activePhaseId: phaseId }),
    setActiveSlideId: (slideId: string) => set({ activeSlideId: slideId }),
    setDrawingPreview: (preview: DrawingPreviewInput | null) =>
      set({ drawingPreview: preview }),
    resetSession: (init?: Partial<SessionStoreState>) =>
      set((state) => ({
        ...state,
        drawingPreview: null,
        ...init,
      })),

    setActiveTool: (tool) => set({ activeTool: tool }),
    setContinuousDrawing: (val) => set({ continuousDrawing: val }),
    toggleContinuousDrawing: () =>
      set((s) => ({ continuousDrawing: !s.continuousDrawing })),
    setColor: (color) => set((s) => (s.color === color ? s : { color })),
    setCustomColor: (customColor) =>
      set((s) => (s.customColor === customColor ? s : { customColor })),
    setStrokeWidth: (strokeWidth) =>
      set((s) => (s.strokeWidth === strokeWidth ? s : { strokeWidth })),
    setFontSize: (fontSize) =>
      set((s) => (s.fontSize === fontSize ? s : { fontSize })),
    setMarkerMode: (markerMode) =>
      set((s) => (s.markerMode === markerMode ? s : { markerMode })),
    setIsDragging: (isDragging) =>
      set((s) => (s.isDragging === isDragging ? s : { isDragging })),
    setIsObjectOptionsOpen: (isObjectOptionsOpen) =>
      set((s) =>
        s.isObjectOptionsOpen === isObjectOptionsOpen
          ? s
          : { isObjectOptionsOpen },
      ),
    setConnectingPlayerId: (id) => set({ connectingPlayerId: id }),
    setActiveMarkerOptionTab: (tab) => set({ activeMarkerOptionTab: tab }),
    setTeamVisibility: (visibility) => set({ teamVisibility: visibility }),
    setClipboard: (clipboard) => set({ clipboard }),

    selectObject: (obj, multi = false) =>
      set((s) => selectObjectTransition(s, obj, multi)),
    selectObjects: (objects, multi = false) =>
      set((s) => selectObjectsTransition(s, objects, multi)),
    clearSelection: () => set({ ...CLEARED_SELECTION }),

    setWorkspaceMode: (mode) =>
      set((s) =>
        s.workspaceMode === mode ? s : transitionWorkspaceMode(s, mode),
      ),
    toggleWorkspaceMode: () =>
      set((s) =>
        transitionWorkspaceMode(
          s,
          s.workspaceMode === 'board' ? 'director' : 'board',
        ),
      ),
    setBoardInputMode: (mode) =>
      set((s) => {
        if (s.boardInputMode === mode) return s;
        if (mode === 'video') {
          const rightPanelTab =
            s.panels.rightPanelTab === 'formation' ||
            s.panels.rightPanelTab === 'squad'
              ? s.panels.rightPanelTab
              : 'formation';
          return {
            boardInputMode: 'video',
            activeTool: 'select',
            workspaceMode: 'board',
            panels: { ...s.panels, rightPanelTab },
          };
        }
        return { boardInputMode: 'still' };
      }),
    toggleBoardInputMode: () =>
      set((s) => {
        const nextMode: BoardInputMode =
          s.boardInputMode === 'video' ? 'still' : 'video';
        if (nextMode === 'video') {
          const rightPanelTab =
            s.panels.rightPanelTab === 'formation' ||
            s.panels.rightPanelTab === 'squad'
              ? s.panels.rightPanelTab
              : 'formation';
          return {
            boardInputMode: 'video',
            activeTool: 'select',
            workspaceMode: 'board',
            panels: { ...s.panels, rightPanelTab },
          };
        }
        return { boardInputMode: 'still' };
      }),
    toggleSidebar: () =>
      set((s) => ({
        panels: { ...s.panels, sidebarOpen: !s.panels.sidebarOpen },
      })),
    setSidebarOpen: (open) =>
      set((s) => ({ panels: { ...s.panels, sidebarOpen: open } })),
    setInspectorOpen: (open) =>
      set((s) => ({ panels: { ...s.panels, inspectorOpen: open } })),
    setRightPanelTab: (tab) =>
      set((s) => ({
        panels: { ...s.panels, rightPanelTab: tab, inspectorOpen: true },
      })),
    toggleRightPanel: () =>
      set((s) => ({
        panels: { ...s.panels, isRightPanelOpen: !s.panels.isRightPanelOpen },
      })),
    setRightPanelOpen: (open) =>
      set((s) => ({ panels: { ...s.panels, isRightPanelOpen: open } })),
    toggleLayoutPreview: () =>
      set((s) =>
        layoutPreviewTransition(s.panels, !s.panels.layoutPreviewOpen),
      ),
    setLayoutPreviewOpen: (open) =>
      set((s) => layoutPreviewTransition(s.panels, open)),
    openExportModal: (target) =>
      set((s) => ({
        pendingExport: target ?? null,
        panels: { ...s.panels, exportModalOpen: true },
      })),
    closeExportModal: () =>
      set((s) => ({
        pendingExport: null,
        panels: { ...s.panels, exportModalOpen: false },
      })),
    openProjectManagerModal: () =>
      set((s) => ({ panels: { ...s.panels, projectManagerModalOpen: true } })),
    closeProjectManagerModal: () =>
      set((s) => ({ panels: { ...s.panels, projectManagerModalOpen: false } })),
    setSaveStatus: (saveStatus) => set({ saveStatus }),
    setLastSavedAt: (lastSavedAt) => set({ lastSavedAt }),
    setIsExporting: (isExporting) => set({ isExporting }),
    setStageAspect: (stageAspect) => set({ stageAspect }),
  }));
}
