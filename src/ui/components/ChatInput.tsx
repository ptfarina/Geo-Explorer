import React, { useState, useRef, useEffect } from 'react';
import { SendIcon, PaperclipIcon } from './Icons';

interface ChatInputProps {
  onSendMessage: (description: string, image: File | null) => void;
  isLoading: boolean;
  visionSupported: boolean;
}

const ChatInput: React.FC<ChatInputProps> = ({ onSendMessage, isLoading, visionSupported }) => {
  const [description, setDescription] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImage(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const clearImage = () => {
    setImage(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!description.trim() && !image) || isLoading) return;
    onSendMessage(description, image);
    setDescription('');
    clearImage();
  };

  return (
    <form onSubmit={handleSubmit} className="p-3 bg-gray-800/80 backdrop-blur-sm border-t border-gray-700/50 flex-shrink-0">
      {imagePreview && !visionSupported && (
        <p className="mb-2 text-xs text-amber-300">
          O modelo selecionado não aceita imagens; o anexo será ignorado. Escolha um modelo com 👁 nas configurações.
        </p>
      )}
      {imagePreview && (
        <div className="mb-3 relative w-20 group">
          <img src={imagePreview} alt="Pré-visualização" className="w-20 h-20 object-cover rounded-lg shadow-lg" />
          <button
            type="button"
            onClick={clearImage}
            className="absolute -top-2 -right-2 bg-gray-700 text-white rounded-full p-1 leading-none w-6 h-6 flex items-center justify-center text-sm ring-2 ring-gray-800 hover:bg-red-500 transition-all"
            aria-label="Remover imagem"
          >
            &#x2715;
          </button>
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
          className="flex-1 bg-gray-700/50 text-white placeholder-gray-400 px-3 py-2 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 transition text-sm"
          rows={2}
          disabled={isLoading}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
        />
        <label
          htmlFor="image-upload"
          className="p-3 bg-gray-700/50 rounded-lg cursor-pointer hover:bg-gray-600/50 transition-colors flex items-center"
          title="Anexar imagem"
        >
          <PaperclipIcon className="w-5 h-5 text-gray-300" />
        </label>
        <button
          type="submit"
          disabled={isLoading || (!description.trim() && !image)}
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
