import React from 'react';
import { ChatMessage as ChatMessageType } from '../types';
import { BotIcon, UserIcon, MapPinIcon } from './Icons';
import AnnotatedImage from './AnnotatedImage';
import { resolveColor } from '../../shared/annotations';

interface ChatMessageProps {
  message: ChatMessageType;
  onSuggestionClick: (query: string) => void;
}

const ChatMessage: React.FC<ChatMessageProps> = ({ message, onSuggestionClick }) => {
  const { role, content, image, mapSuggestions, notice, annotations, sources } = message;
  const isUser = role === 'user';
  const isPending = content === '...';
  const legend = (annotations ?? [])
    .map((a) => ('text' in a ? { color: a.color, label: a.text } : { color: a.color, label: a.label }))
    .filter((x): x is { color?: string; label?: string } => !!x.label);

  return (
    <div className={`flex items-start gap-2 my-3 animate-fade-in ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-lg ${isUser ? 'bg-gray-600' : 'bg-indigo-600'}`}>
        {isUser ? <UserIcon className="w-5 h-5 text-white" /> : <BotIcon className="w-5 h-5 text-white" />}
      </div>

      <div className={`max-w-[85%] p-3 rounded-2xl shadow-md text-sm ${isUser ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-lg' : 'bg-gray-700 rounded-bl-lg'}`}>
        {notice && <p className="mb-2 text-xs text-amber-300">{notice}</p>}
        <div className={`whitespace-pre-wrap break-words ${isPending ? 'animate-pulse' : ''}`}>
          {isPending ? (message.status || 'Pensando...') : content}
        </div>
        {image && <AnnotatedImage src={image} alt={isUser ? 'Anexo enviado' : 'Imagem analisada'} annotations={annotations} />}

        {legend.length > 0 && (
          <div className="mt-3 border-t border-white/20 pt-2">
            <h4 className="text-xs font-semibold text-gray-300 mb-1.5">Anotações na imagem:</h4>
            <div className="flex flex-wrap gap-1.5">
              {legend.map((item, index) => (
                <span key={index} className="inline-flex items-center gap-1.5 text-[11px] bg-white/10 rounded px-2 py-1 text-gray-100">
                  <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: resolveColor(item.color) }} />
                  {item.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {mapSuggestions && mapSuggestions.length > 0 && (
          <div className="mt-3 border-t border-white/20 pt-3">
            <h4 className="text-xs font-semibold text-gray-300 mb-2">Você quis dizer:</h4>
            <div className="flex flex-col items-start gap-1.5">
              {mapSuggestions.map((suggestion, index) => (
                <button
                  key={index}
                  onClick={() => onSuggestionClick(suggestion)}
                  className="text-left text-sm text-indigo-200 hover:text-white bg-white/5 hover:bg-white/10 rounded-md px-2.5 py-1.5 transition-all w-full flex items-center gap-2"
                >
                  <MapPinIcon className="w-4 h-4 flex-shrink-0 text-indigo-300" />
                  <span className="flex-1">{suggestion}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {sources && sources.length > 0 && (
          <div className="mt-3 border-t border-white/20 pt-3">
            <h4 className="text-xs font-semibold text-gray-300 mb-2">Fontes consultadas (verificação web):</h4>
            <ul className="text-xs space-y-1.5">
              {sources.map((source, index) => (
                <li key={index} className="truncate">
                  <span className="text-cyan-300 mr-1">[{index + 1}]</span>
                  <a
                    href={source.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-300 hover:underline"
                    title={source.uri}
                  >
                    {source.title}
                  </a>
                  <span className="text-gray-400 ml-1">· {source.provider}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatMessage;
