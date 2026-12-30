import type React from 'react';
import { Composition } from 'remotion';
import { DomainTacticalProjectSchema } from '@/lib/types/tactical/domain-hierarchy';
import sampleProject25d from './sample-project-25d.json';
import { TacticalBoard25DComposition } from './TacticalBoard25DComposition';
import {
  resolveTacticalVideoMetadata,
  type TacticalVideoProps,
  VIDEO_FPS,
} from './tactical-video-adapter';

const defaultProject25d: TacticalVideoProps =
  DomainTacticalProjectSchema.parse(sampleProject25d);

export function RemotionRoot(): React.JSX.Element {
  return (
    <>
      <Composition
        id="TacticalBoard"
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
        defaultProps={defaultProject25d}
        width={1080}
        height={1350}
        fps={VIDEO_FPS}
        durationInFrames={180}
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
        defaultProps={defaultProject25d}
        width={1080}
        height={1350}
        fps={VIDEO_FPS}
        durationInFrames={180}
      />
    </>
  );
}
