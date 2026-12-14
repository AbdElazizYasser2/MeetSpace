export interface EgressEventInfo {
  egressId: string;
  status: string;
  error: string | null;
  sizeBytes: number | null;
  durationSeconds: number | null;
}

export type Viewer = 'HOST' | 'PARTICIPANT';
