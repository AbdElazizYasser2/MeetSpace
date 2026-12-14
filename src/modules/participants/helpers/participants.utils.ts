import type { Meeting } from '../../meetings/schemas/meeting.schema';
import type { Participant } from '../schemas/participant.schema';

export function toParticipantView(
  participant: Participant,
  names: Map<string, string>,
) {
  const connectedSince = participant.connectedSince ?? null;

  return {
    id: participant._id,
    userId: participant.userId,
    displayName: names.get(participant.userId) ?? 'Unknown',
    role: participant.role,
    status: participant.status,
    connected: connectedSince !== null,
    connectedSince,
    firstJoinedAt: participant.firstJoinedAt ?? null,
    totalSeconds: participant.totalSeconds ?? 0,
    admittedAt: participant.admittedAt,
    lastSeenAt: participant.lastSeenAt,
    createdAt: participant.createdAt,
  };
}

export function toSettingsView(meeting: Meeting) {
  return {
    muteOnEntry: meeting.settings.muteOnEntry,
    chatEnabled: meeting.settings.chatEnabled,
    recordingAllowed: meeting.settings.recordingAllowed,
  };
}
