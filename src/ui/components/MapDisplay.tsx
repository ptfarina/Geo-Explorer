import React, { useState, useEffect } from 'react';
import { RecenterIcon } from './Icons';
import { MapConfig } from '../types';

interface MapDisplayProps {
  config: MapConfig | null;
}

const MapDisplay: React.FC<MapDisplayProps> = ({ config }) => {
  const [iframeKey, setIframeKey] = useState(Date.now());

  useEffect(() => {
    setIframeKey(Date.now());
  }, [config]);

  const isInvalidQuery = !config || (config.type === 'search' && (!config.query || config.query === '__NO_RESULT__'));

  let mapSrc = 'about:blank';
  if (!isInvalidQuery && config) {
    if (config.type === 'search') {
      mapSrc = `https://maps.google.com/maps?q=${encodeURIComponent(config.query)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
    } else {
      mapSrc = `https://maps.google.com/maps?saddr=${encodeURIComponent(config.origin)}&daddr=${encodeURIComponent(config.destination)}&output=embed`;
    }
  }

  return (
    <div className="relative h-full w-full bg-gray-800 rounded-lg overflow-hidden shadow-lg flex items-center justify-center">
      {isInvalidQuery ? (
        <div className="text-center text-gray-400 p-4">
          <p className="font-semibold">Nenhum local para exibir</p>
          <p className="text-xs mt-1">
            {config?.type === 'search' && config.query === '__NO_RESULT__'
              ? 'Não foi possível determinar um local específico.'
              : 'Encontre um lugar ou rota para ver no mapa.'}
          </p>
        </div>
      ) : (
        <>
          <iframe
            key={iframeKey}
            title="Mapa"
            width="100%"
            height="100%"
            style={{ border: 0, filter: 'invert(1) hue-rotate(180deg)' }}
            loading="lazy"
            src={mapSrc}
          />
          <button
            onClick={() => setIframeKey(Date.now())}
            className="absolute top-2 right-2 bg-gray-900 bg-opacity-80 text-white rounded-md p-2 shadow-lg hover:bg-opacity-100"
            aria-label="Recentralizar mapa"
            title="Recentralizar mapa"
          >
            <RecenterIcon className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
};

export default MapDisplay;
