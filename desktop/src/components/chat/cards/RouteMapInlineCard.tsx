import React from 'react';
import { ExternalLink, MapPin, Clock, Route } from 'lucide-react';
import { ChatCardPayload } from '../../../types';

export interface RouteMapInlineCardProps {
  card: ChatCardPayload;
}

function asString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function asNumber(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

export const RouteMapInlineCard: React.FC<RouteMapInlineCardProps> = ({ card }) => {
  const data = card.data || {};
  const origin = asString(data.origin);
  const destination = asString(data.destination);
  const durationSec = asNumber(data.duration_sec);
  const distanceMeters = asNumber(data.distance_meters);
  const mapsUrl =
    asString(data.maps_url) ||
    (card.action_value && /^https?:\/\//i.test(card.action_value) ? card.action_value : '');

  const durationText =
    durationSec && durationSec > 0 ? `${Math.ceil(durationSec / 60)} min` : '';
  const distanceText =
    distanceMeters && distanceMeters > 0
      ? `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`
      : '';

  return (
    <div className="mt-3 p-4 rounded-2xl bg-white dark:bg-[#12151A] border border-zinc-200 dark:border-[#222730] shadow-sm max-w-lg">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
          <MapPin size={18} className="text-blue-600 dark:text-blue-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[10px] font-bold tracking-wider text-blue-600 dark:text-blue-400">
            ROTA E TRÂNSITO
          </div>
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {card.title || (origin && destination ? `${origin} → ${destination}` : 'Trajeto calculado')}
          </div>
          {card.subtitle && (
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{card.subtitle}</div>
          )}
        </div>
      </div>

      {(durationText || distanceText) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {durationText && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
              <Clock size={12} />
              Tempo: {durationText}
            </span>
          )}
          {distanceText && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
              <Route size={12} />
              Distância: {distanceText}
            </span>
          )}
        </div>
      )}

      {mapsUrl && (
        <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Abrir no Google Maps
            <ExternalLink size={12} />
          </a>
        </div>
      )}
    </div>
  );
};
