import type React from 'react';
import { Composition } from 'remotion';
import sampleProject from './sample-project.json';
import { TacticalBoardComposition } from './TacticalBoardComposition';
import {
  resolveTacticalVideoMetadata,
  type TacticalVideoProps,
  VIDEO_FPS,
} from './tactical-video-adapter';

export function RemotionRoot(): React.JSX.Element {
  return (
    <Composition
      id="TacticalBoard"
      component={TacticalBoardComposition}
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
      width={1080}
      height={1350}
      fps={VIDEO_FPS}
      durationInFrames={90}
    />
  );
}
