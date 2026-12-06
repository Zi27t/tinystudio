import React from 'react';
import {Composition} from 'remotion';
import rawManifest from '../tinystudio.json';
import {Episode} from './Episode';
import type {Manifest} from './types';

const manifest = rawManifest as unknown as Manifest;

export const RemotionRoot: React.FC = () => {
  const fps = manifest.fps || 30;
  const shotsEnd = (manifest.shots || []).reduce(
    (max, s) => Math.max(max, (s.from || 0) + (s.durationInFrames || 0)),
    0,
  );
  const voFrames = Math.ceil((manifest.voiceoverTotalSec || 0) * fps);
  const durationInFrames = Math.max(shotsEnd, voFrames, fps * 3);

  return (
    <Composition
      id="Episode"
      component={Episode}
      durationInFrames={durationInFrames}
      fps={fps}
      width={manifest.width || 1920}
      height={manifest.height || 1080}
    />
  );
};
