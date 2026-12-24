import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react';
import { useAuthOrganizationId, useAuthToken } from './state/authentication';

type Interaction =
  | 'Workspace switched'
  | 'Document previewed'
  | 'Document downloaded'
  | 'Documents bulk downloaded'
  | 'Report printed'
  | 'Report exported'
  | 'Report filters applied'
  | 'Report comparison enabled'
  | 'Custom view created'
  | 'Audit log viewed'
  | 'Audit log filtered'
  | 'Upgrade prompt viewed'
  | 'Upgrade clicked'
  | 'Feature restriction encountered';

type Surface =
  | 'go-menu'
  | 'go-checkout'
  | 'enterprise-menu'
  | 'license'
  | 'features'
  | 'woocommerce';
type TrackInteraction = (
  event: Interaction,
  details?: { surface?: Surface; count?: number; format?: 'pdf' },
) => void;

export const InteractionContext = createContext<TrackInteraction>(
  /** Pages outside an initialized dashboard do not collect interactions. */
  () => undefined,
);

/** Send only explicitly selected fields to the authenticated server without delaying navigation. */
export function useInteractionSender(enabled: boolean): TrackInteraction {
  const token = useAuthToken();
  const organizationId = useAuthOrganizationId();
  return useCallback<TrackInteraction>(
    /** Keep failed telemetry independent from application error handlers and retry logic. */
    (event, { surface, count, format } = {}) => {
      if (!enabled || !token || !organizationId) return;
      void fetch('/api/interactions', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'organization-id': organizationId,
        },
        body: JSON.stringify({ event, surface, count, format }),
      }).catch(
        /** Network failures must never interrupt a user action. */
        () => undefined,
      );
    },
    [enabled, token, organizationId],
  );
}

/** Access the dashboard sender without subscribing to additional metadata queries. */
export function useTrackInteraction() {
  return useContext(InteractionContext);
}

/** Report a visible element once per appearance, including under React Strict Mode. */
export function useInteractionView(
  event: Extract<
    Interaction,
    | 'Upgrade prompt viewed'
    | 'Feature restriction encountered'
    | 'Document previewed'
    | 'Audit log viewed'
    | 'Report printed'
  >,
  visible: boolean,
  surface?: Surface,
) {
  const track = useTrackInteraction();
  const viewed = useRef(false);
  useEffect(
    /** Reset the impression only when this element actually leaves the screen. */
    () => {
      if (visible && !viewed.current)
        track(event, {
          surface,
          format: event === 'Report printed' ? 'pdf' : undefined,
        });
      viewed.current = visible;
    },
    [event, visible, surface, track],
  );
}
