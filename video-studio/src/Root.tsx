import type React from 'react';
import { Composition } from 'remotion';
import sampleProject from './sample-project.json';
import sampleProject25d from './sample-project-25d.json';
import { TacticalBoard25DComposition } from './TacticalBoard25DComposition';
import { TacticalBoardComposition } from './TacticalBoardComposition';
import {
  resolveTacticalVideoMetadata,
  type TacticalVideoProps,
  VIDEO_FPS,
} from './tactical-video-adapter';

function TacticalBoardRouter(props: TacticalVideoProps): React.JSX.Element {
  const meta = resolveTacticalVideoMetadata(props);
  if (meta.renderMode === 'tactical_25d') {
    return <TacticalBoard25DComposition {...props} />;
  }
  return <TacticalBoardComposition {...props} />;
}

export function RemotionRoot(): React.JSX.Element {
  return (
    <>
      <Composition
        id="TacticalBoard"
        component={TacticalBoardRouter}
        calculateMetadata={({ props }) => {
          const meta = resolveTacticalVideoMetadata(props);
          return {
            width: meta.width,
            height: meta.height,
            fps: meta.fps,
            durationInFrames: meta.durationInFrames,
          };
        }}
        defaultProps={sampleProject as unknown as TacticalVideoProps}
        width={1920}
        height={1080}
        fps={VIDEO_FPS}
        durationInFrames={90}
      />
      <Composition
        id="TacticalBoard25DPreview"
        component={TacticalBoard25DComposition}
        calculateMetadata={({ props }) => {
          const meta = resolveTacticalVideoMetadata(props);
          return {
            width: meta.width,
            height: meta.height,
            fps: meta.fps,
            durationInFrames: meta.durationInFrames,
          };
        }}
        defaultProps={sampleProject25d as unknown as TacticalVideoProps}
        width={1080}
        height={1350}
        fps={VIDEO_FPS}
        durationInFrames={180}
      />
    </>
  );
}
