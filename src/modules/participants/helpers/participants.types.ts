import type { MeetingStatus } from '../../../common/constants/meetings.constant';
import type {
  ParticipantRole,
  ParticipantStatus,
} from '../../../common/constants/participants.constant';

export interface NewParticipant {
  meetingId: string;
  userId: string;
  role: ParticipantRole;
  status: ParticipantStatus;
  admittedAt: Date | null;
  admittedBy: string | null;
  lastSeenAt: Date | null;
}

export interface ConnectionInfo {
  url: string;
  token: string;
  expiresInSeconds: number;
}

export interface JoinResult {
  participantId: string;
  meetingId: string;
  status: ParticipantStatus;
  role: ParticipantRole;
  displayName: string;
  settings: {
    muteOnEntry: boolean;
    chatEnabled: boolean;
    recordingAllowed: boolean;
  };
  connection: ConnectionInfo | null;
}

export interface MyParticipantStatus {
  participantId: string;
  status: ParticipantStatus;
  role: ParticipantRole;
  meetingStatus: MeetingStatus;
}
