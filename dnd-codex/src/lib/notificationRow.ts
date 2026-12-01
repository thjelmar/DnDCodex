// Map a `notifications` row (with its embedded actor profile and campaign) to
// an AppNotification. Security N1: the payload is written by whoever sent the
// notification, so the sender and campaign names shown in the bell come from
// the database (the actor_id profile and the campaign row), never from
// payload.actorName / payload.campaignName. The one exception is the campaign
// name on 'session_reminder', which only the service role can insert
// (migration 0053), used as a fallback if the campaign row isn't readable.

export type NotificationType =
  | 'session_suggested'
  | 'session_approved'
  | 'session_declined'
  | 'session_scheduled'
  | 'session_rescheduled'
  | 'session_rsvp'
  | 'session_reminder'

export interface AppNotification {
  id: string
  campaignId: string
  actorId: string | null
  /** Sender's display name from the actor_id profile (never from the payload). */
  actorName: string
  /** Campaign name from the campaign row (never from the payload). */
  campaignName: string
  type: NotificationType
  /** Render context, e.g. { date, time, status }. The sender writes it, so the
   *  names it carries aren't trusted for display (see toAppNotification below). */
  payload: Record<string, unknown>
  readAt: string | null
  createdAt: string
}

export const UNKNOWN_SENDER = 'Someone'

type Embedded<T> = T | T[] | null | undefined

export interface NotificationRow {
  id: string
  campaign_id: string
  actor_id: string | null
  type: string
  payload: Record<string, unknown> | null
  read_at: string | null
  created_at: string
  actor?: Embedded<{ display_name: string | null }>
  campaign?: Embedded<{ name: string | null }>
}

function one<T>(v: Embedded<T>): T | null {
  return (Array.isArray(v) ? v[0] : v) ?? null
}

export function toAppNotification(r: NotificationRow): AppNotification {
  const payload = r.payload ?? {}
  const type = r.type as NotificationType
  const actorName = (r.actor_id && one(r.actor)?.display_name?.trim()) || UNKNOWN_SENDER
  const reminderName = type === 'session_reminder' && typeof payload.campaignName === 'string' ? payload.campaignName : ''
  const campaignName = one(r.campaign)?.name?.trim() || reminderName
  return {
    id: r.id,
    campaignId: r.campaign_id,
    actorId: r.actor_id ?? null,
    actorName,
    campaignName,
    type,
    payload,
    readAt: r.read_at ?? null,
    createdAt: r.created_at,
  }
}
