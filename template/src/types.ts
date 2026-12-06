export type ShotStatus = 'pending' | 'working' | 'done';

export type Shot = {
  id: string;
  title: string;
  from: number;
  durationInFrames: number;
  status: ShotStatus;
  scriptExcerpt?: string;
  file?: string;
  component?: string;
  locked?: boolean;
};

export type VoiceOver = {file: string; durationSec: number};

export type Manifest = {
  title: string;
  fps: number;
  width: number;
  height: number;
  background?: string;
  voiceover: VoiceOver[];
  voiceoverTotalSec: number;
  shots: Shot[];
};
