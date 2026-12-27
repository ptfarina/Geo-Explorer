import React from 'react';
import { ChatMessage as ChatMessageType } from '../types';
import { BotIcon, UserIcon, MapPinIcon } from './Icons';

interface ChatMessageProps {
  message: ChatMessageType;
  onSuggestionClick: (query: string) => void;
}

const ChatMessage: React.FC<ChatMessageProps> = ({ message, onSuggestionClick }) => {
  const { role, content, image, mapSuggestions, notice, status } = message;
  const isUser = role === 'user';
  const isPending = content === '...';

  return (
    <div className={`flex items-start gap-2 my-3 animate-fade-in ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-lg ${isUser ? 'bg-gray-600' : 'bg-indigo-600'}`}>
        {isUser ? <UserIcon className="w-5 h-5 text-white" /> : <BotIcon className="w-5 h-5 text-white" />}
      </div>

      <div className={`max-w-[85%] p-3 rounded-2xl shadow-md text-sm ${isUser ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-lg' : 'bg-gray-700 rounded-bl-lg'}`}>
        {notice && <p className="mb-2 text-xs text-amber-300">{notice}</p>}
        <div className={`whitespace-pre-wrap break-words ${isPending ? 'animate-pulse' : ''}`}>
          {isPending ? (status || 'Pensando...') : content}
        </div>
        {image && <img src={image} alt="Anexo enviado" className="mt-3 rounded-lg max-w-[200px] shadow-xl" />}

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
      </div>
    </div>
  );
};

export default ChatMessage;
