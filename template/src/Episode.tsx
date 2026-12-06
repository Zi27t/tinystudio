import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile} from 'remotion';
import rawManifest from '../tinystudio.json';
import {shots} from './shots';
import {Placeholder} from './components/Placeholder';
import type {Manifest} from './types';

const manifest = rawManifest as unknown as Manifest;

export const Episode: React.FC = () => {
  const fps = manifest.fps || 30;
  let voFrom = 0;
  return (
    <AbsoluteFill style={{backgroundColor: manifest.background || '#0b0b0f'}}>
      {(manifest.shots || []).map((shot) => {
        // لقطة مكررة من التايملاين تستخدم مكوّن اللقطة الأصلية
        const ShotComponent = shots[shot.component || shot.id];
        return (
          <Sequence key={shot.id} from={shot.from} durationInFrames={shot.durationInFrames} name={`${shot.id} ${shot.title}`}>
            {ShotComponent ? <ShotComponent /> : <Placeholder shot={shot} />}
          </Sequence>
        );
      })}
      {(manifest.voiceover || []).map((vo) => {
        const from = voFrom;
        voFrom += Math.ceil(vo.durationSec * fps);
        return (
          <Sequence key={vo.file} from={from} name="Voice-over">
            <Audio src={staticFile(vo.file)} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
