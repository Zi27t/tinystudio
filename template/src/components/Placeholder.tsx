import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Shot} from '../types';

// تظهر بدل أي لقطة لسه ما انبنت، حتى يبين شكل الحلقة من أول لحظة
export const Placeholder: React.FC<{shot: Shot}> = ({shot}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const progress = interpolate(frame, [0, durationInFrames], [0, 100], {
    extrapolateRight: 'clamp',
  });
  const working = shot.status === 'working';

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#15151a',
        justifyContent: 'center',
        alignItems: 'center',
        fontFamily: '"Segoe UI", Tahoma, sans-serif',
        direction: 'rtl',
        color: '#e6e6e9',
      }}
    >
      <div style={{fontSize: 40, color: working ? '#7aa7ff' : '#8a8a94', marginBottom: 18}}>
        {working ? 'Claude يبني هاي اللقطة هسه…' : 'لقطة بانتظار البناء'}
      </div>
      <div style={{fontSize: 88, fontWeight: 600}}>
        {shot.id} · {shot.title}
      </div>
      {shot.scriptExcerpt ? (
        <div style={{fontSize: 34, color: '#a3a3ad', marginTop: 28, maxWidth: 1400, textAlign: 'center', lineHeight: 1.6}}>
          {shot.scriptExcerpt}
        </div>
      ) : null}
      <div style={{position: 'absolute', bottom: 80, width: 1200, height: 6, background: '#2a2a31', borderRadius: 3}}>
        <div style={{width: `${progress}%`, height: '100%', background: working ? '#7aa7ff' : '#55555f', borderRadius: 3}} />
      </div>
    </AbsoluteFill>
  );
};
