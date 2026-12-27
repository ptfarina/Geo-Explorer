import React, { useState, useRef, useEffect } from 'react';
import { SendIcon, PaperclipIcon, MapIcon } from './Icons';
import type { MapCapture } from '../bridge';
import type { Attachment } from '../types';
import { formatMapContextSummary } from '../../shared/mapContext';
import { prepareImage } from '../utils';

interface ChatInputProps {
  onSendMessage: (description: string, attachment: Attachment | null) => void;
  isLoading: boolean;
  visionSupported: boolean;
  acceptedMimeTypes?: string[];
  mapCapture: MapCapture | null;
  capturingMap: boolean;
  onCaptureMap: () => void;
  onClearMapCapture: () => void;
}

const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  isLoading,
  visionSupported,
  acceptedMimeTypes,
  mapCapture,
  capturingMap,
  onCaptureMap,
  onClearMapCapture,
}) => {
  const [description, setDescription] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onClearMapCapture();
      setImage(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const clearImage = () => {
    setImage(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!description.trim() && !image && !mapCapture) || isLoading || preparing) return;

    let attachment: Attachment | null = null;
    try {
      if (image) {
        const prepared = await prepareImage(image, acceptedMimeTypes);
        attachment = {
          mimeType: prepared.mimeType,
          data: prepared.data,
          preview: prepared.preview,
          source: 'file',
        };
      } else if (mapCapture) {
        attachment = {
          mimeType: mapCapture.mimeType,
          data: mapCapture.dataUrl.split(',')[1],
          preview: mapCapture.dataUrl,
          source: 'map',
          context: mapCapture.context,
        };
      }
    } catch (err) {
      setPreparing(false);
      alert(`Falha ao preparar imagem: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    onSendMessage(description, attachment);
    setDescription('');
    clearImage();
    onClearMapCapture();
  };

  return (
    <form onSubmit={handleSubmit} className="p-3 bg-gray-800/80 backdrop-blur-sm border-t border-gray-700/50 flex-shrink-0 space-y-2">
      <button
        type="button"
        onClick={() => { clearImage(); onCaptureMap(); }}
        disabled={isLoading || capturingMap || preparing}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-cyan-900/60 hover:bg-cyan-800/70 disabled:opacity-50 border border-cyan-600/40 text-cyan-100 text-xs font-semibold transition-colors"
        title="Capturar a vista atual da aba do Google Maps e anexar à análise"
      >
        <MapIcon className="w-4 h-4" />
        {capturingMap ? 'Capturando mapa...' : 'Enviar imagem'}
        <span className="font-normal text-cyan-300/80">· Google Maps ao vivo</span>
      </button>

      {(imagePreview || mapCapture) && !visionSupported && (
        <p className="text-xs text-amber-300">
          O modelo selecionado não aceita imagens; o anexo será ignorado. Escolha um modelo com 👁.
        </p>
      )}

      {(imagePreview || mapCapture) && (
        <div className="relative flex items-start gap-3 bg-gray-700/40 rounded-lg p-2">
          <img
            src={mapCapture ? mapCapture.dataUrl : imagePreview!}
            alt={mapCapture ? 'Captura do Google Maps' : 'Pré-visualização'}
            className="w-24 h-16 object-cover rounded-md shadow-lg border border-gray-600"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-cyan-200">
              {mapCapture ? 'Vista atual do Google Maps' : 'Imagem anexada'}
            </div>
            {mapCapture && (
              <div className="text-[11px] text-gray-300 truncate mt-0.5" title={formatMapContextSummary(mapCapture.context)}>
                {formatMapContextSummary(mapCapture.context) || 'Captura da aba ativa'}
              </div>
            )}
            <button
              type="button"
              onClick={mapCapture ? onClearMapCapture : clearImage}
              className="mt-1 text-[11px] text-red-300 hover:text-red-200 underline"
            >
              Remover
            </button>
          </div>
        </div>
      )}

      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageChange}
        accept="image/*"
        className="hidden"
        id="image-upload"
      />
      <div className="flex items-end gap-2">
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descreva um lugar, peça rotas ou planeje uma viagem..."
          className="flex-1 min-w-0 bg-gray-700/50 text-white placeholder-gray-400 px-3 py-2 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 transition text-sm"
          rows={2}
          disabled={isLoading}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit(e);
            }
          }}
        />
        <label
          htmlFor="image-upload"
          className="p-3 bg-gray-700/50 rounded-lg cursor-pointer hover:bg-gray-600/50 transition-colors flex items-center"
          title="Anexar arquivo de imagem"
        >
          <PaperclipIcon className="w-5 h-5 text-gray-300" />
        </label>
        <button
          type="submit"
          disabled={isLoading || preparing || (!description.trim() && !image && !mapCapture)}
          className="p-3 bg-indigo-600 rounded-lg disabled:bg-indigo-400 disabled:cursor-not-allowed hover:bg-indigo-700 transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500"
          aria-label="Enviar mensagem"
        >
          <SendIcon className="w-5 h-5 text-white" />
        </button>
      </div>
    </form>
  );
};

export default ChatInput;
