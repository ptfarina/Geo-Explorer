import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { CatalogModel } from '../api/models';
import type { ChatTurn, Settings } from '../api/types';
import { parseDirectives, type MapConfig } from '../shared/directives';
import { bridge, BridgeError, connectChat } from './bridge';
import ChatInput from './components/ChatInput';
import ChatMessage from './components/ChatMessage';
import MapDisplay from './components/MapDisplay';
import { MapIcon, SettingsIcon, TrashIcon } from './components/Icons';
import { IMAGE_SYSTEM_INSTRUCTION, TEXT_SYSTEM_INSTRUCTION } from './prompts';
import { ChatMessage as ChatMessageType } from './types';
import { prepareImage } from './utils';

const welcomeMessage: ChatMessageType = {
  id: 'init',
  role: 'model',
  content: 'Olá! Descreva um lugar, envie uma imagem ou peça uma rota. Depois me peça para planejar uma viagem!',
};

const App: React.FC = () => {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [modelError, setModelError] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessageType[]>([welcomeMessage]);
  const [mapConfig, setMapConfig] = useState<MapConfig | null>(null);
  const [showMap, setShowMap] = useState(() => window.innerWidth >= 760);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  const selectedModel = models.find((m) => m.id === settings?.model);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatHistory]);

  const reloadModels = useCallback(async (refresh = false) => {
    try {
      const res = await bridge.getModels(refresh);
      setModels(res.models);
      setSettings(res.settings);
      setModelError('');
    } catch (e) {
      setModelError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await bridge.getSettings();
        setSettings(res.settings);
      } catch (e) {
        setModelError(e instanceof Error ? e.message : String(e));
      }
      await reloadModels();
    })();
  }, [reloadModels]);

  const handleModelChange = async (modelId: string) => {
    setSettings((prev) => (prev ? { ...prev, model: modelId } : prev));
    try {
      const res = await bridge.saveSettings({ model: modelId });
      setSettings(res.settings);
    } catch (e) {
      setModelError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSendMessage = useCallback(async (description: string, imageFile: File | null) => {
    if (isLoading || (!description.trim() && !imageFile)) return;
    if (!settings?.apiKey) {
      setChatHistory((prev) => [...prev, {
        id: `err-${Date.now()}`,
        role: 'model',
        content: 'Configure sua chave da API do Opencode Go antes de enviar mensagens.',
      }]);
      return;
    }

    setIsLoading(true);
    const timestamp = Date.now().toString();
    let userPromptText = description.trim();
    const startNewConversation = !!imageFile;

    if (imageFile && !userPromptText) {
      userPromptText = 'Onde é este lugar? Descreva a localização mostrada na imagem.';
    }

    let image: { mimeType: string; data: string } | undefined;
    let preview: string | undefined;
    let notice: string | undefined;

    if (imageFile) {
      try {
        const accepted = selectedModel
          ? (selectedModel.modalities?.input ?? []).filter((m) => m.startsWith('image/'))
          : undefined;
        if (selectedModel && !selectedModel.vision) {
          notice = `O modelo ${selectedModel.name || selectedModel.id} não aceita imagens; a análise segue apenas o texto. Selecione um modelo com 👁 para geolocalização por foto.`;
        } else {
          const prepared = await prepareImage(imageFile, accepted);
          image = { mimeType: prepared.mimeType, data: prepared.data };
          preview = prepared.preview;
        }
      } catch (e) {
        setIsLoading(false);
        setChatHistory((prev) => [...prev, {
          id: `imgerr-${timestamp}`,
          role: 'model',
          content: `Falha ao processar a imagem: ${e instanceof Error ? e.message : String(e)}`,
        }]);
        return;
      }
    }

    const baseHistory = startNewConversation ? [] : chatHistory;
    const turns: ChatTurn[] = baseHistory
      .filter((m) => m.id !== 'init' && m.content !== '...' && !m.id.startsWith('err-') && !m.id.startsWith('imgerr-'))
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.content }));
    turns.push({ role: 'user', text: userPromptText, image });

    const userMessageId = `u-${timestamp}`;
    const modelMessageId = `m-${timestamp}`;
    setChatHistory([
      ...(startNewConversation ? [welcomeMessage] : baseHistory),
      { id: userMessageId, role: 'user', content: userPromptText, image: preview, notice },
      { id: modelMessageId, role: 'model', content: '...', status: 'Conectando ao Opencode Go...' },
    ]);

    const system = image || startNewConversation ? IMAGE_SYSTEM_INSTRUCTION : TEXT_SYSTEM_INSTRUCTION;
    let accumulated = '';
    const port = connectChat();

    port.onStatus((status) => {
      setChatHistory((prev) => prev.map((msg) =>
        msg.id === modelMessageId && msg.content === '...' ? { ...msg, status } : msg,
      ));
    });

    port.onDelta((delta) => {
      accumulated += delta;
      setChatHistory((prev) => prev.map((msg) =>
        msg.id === modelMessageId ? { ...msg, content: accumulated || '...' } : msg,
      ));
    });

    port.onDone(() => {
      const parsed = parseDirectives(accumulated);
      if (parsed.mapConfig) {
        setMapConfig(parsed.mapConfig);
        setShowMap(true);
      } else if (parsed.suggestions) {
        setMapConfig({ type: 'search', query: '__NO_RESULT__' });
        setShowMap(true);
      }
      setChatHistory((prev) => prev.map((msg) =>
        msg.id === modelMessageId
          ? { ...msg, content: parsed.displayText || '(sem resposta)', mapSuggestions: parsed.suggestions }
          : msg,
      ));
      setIsLoading(false);
      port.disconnect();
    });

    port.onError((error: BridgeError) => {
      const hint = error.data.status === 401 || error.data.status === 403
        ? ' Verifique a chave e a assinatura do Opencode Go em Configurações.'
        : '';
      setChatHistory((prev) => prev.map((msg) =>
        msg.id === modelMessageId
          ? { ...msg, content: `Erro (${error.data.status ?? 'API'}): ${error.message}${hint}` }
          : msg,
      ));
      setIsLoading(false);
      port.disconnect();
    });

    port.send({
      system,
      messages: turns,
      modelId: settings.model,
    });
  }, [isLoading, settings, selectedModel, chatHistory]);

  const handleClearChat = async () => {
    try {
      const res = await bridge.newSession();
      setSettings(res.settings);
    } catch {
      // mantém a sessão atual se o background estiver indisponível
    }
    setChatHistory([welcomeMessage]);
    setMapConfig(null);
  };

  const handleSuggestionClick = (query: string) => {
    setMapConfig({ type: 'search', query });
    setShowMap(true);
  };

  return (
    <div className="h-screen w-screen flex flex-col md:flex-row bg-gray-900 text-gray-100 font-sans overflow-hidden">
      <div className="flex flex-col flex-1 h-full md:w-3/5 border-r-0 md:border-r border-gray-700/50 min-w-0">
        <header className="p-2 border-b border-gray-700/50 bg-gray-800/70 flex flex-col gap-2 flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-bold bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
              Geo Explorer
            </h1>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setShowMap((v) => !v)}
                className={`p-2 rounded-full hover:bg-gray-700 transition-colors ${showMap ? 'text-indigo-300' : 'text-gray-400'}`}
                aria-label="Mostrar ou ocultar mapa"
                title="Mostrar/ocultar mapa"
              >
                <MapIcon className="w-5 h-5" />
              </button>
              <button
                onClick={handleClearChat}
                className="p-2 rounded-full hover:bg-gray-700 transition-colors text-gray-400 hover:text-white"
                aria-label="Limpar conversa e iniciar nova sessão"
                title="Nova conversa"
              >
                <TrashIcon className="w-5 h-5" />
              </button>
              <button
                onClick={() => bridge.openOptions()}
                className="p-2 rounded-full hover:bg-gray-700 transition-colors text-gray-400 hover:text-white"
                aria-label="Configurações"
                title="Configurações"
              >
                <SettingsIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={settings?.model ?? ''}
              onChange={(e) => handleModelChange(e.target.value)}
              className="flex-1 min-w-0 bg-gray-700/70 text-xs text-gray-100 rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              aria-label="Modelo do Opencode Go"
              title="Modelo do Opencode Go"
            >
              {models.length === 0 && (
                <option value={settings?.model ?? ''}>
                  {settings?.model ? `${settings.model} (catálogo indisponível)` : 'Carregando modelos...'}
                </option>
              )}
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name || m.id} · {m.protocol}{m.vision ? ' · 👁' : ''}
                </option>
              ))}
            </select>
            <button
              onClick={() => reloadModels(true)}
              className="text-xs px-2 py-1.5 rounded-md bg-gray-700/70 hover:bg-gray-600 text-gray-300"
              title="Atualizar lista de modelos"
            >
              ↻
            </button>
          </div>
          {(!settings?.apiKey || modelError) && (
            <div className="text-xs text-amber-300 bg-amber-950/40 border border-amber-700/40 rounded-md px-2 py-1.5">
              {!settings?.apiKey ? (
                <>Chave não configurada. <button className="underline font-semibold" onClick={() => bridge.openOptions()}>Abrir configurações</button></>
              ) : (
                <>Catálogo: {modelError} <button className="underline" onClick={() => reloadModels(true)}>tentar de novo</button></>
              )}
            </div>
          )}
        </header>

        <div ref={chatContainerRef} className="flex-1 p-3 overflow-y-auto">
          {chatHistory.map((msg) => (
            <ChatMessage key={msg.id} message={msg} onSuggestionClick={handleSuggestionClick} />
          ))}
        </div>

        <ChatInput
          onSendMessage={handleSendMessage}
          isLoading={isLoading}
          visionSupported={selectedModel ? selectedModel.vision : true}
        />
      </div>

      {showMap && (
        <div className="h-2/5 md:h-full w-full md:w-2/5 p-2 md:p-3 bg-gray-900/50 flex-shrink-0">
          <MapDisplay config={mapConfig} />
        </div>
      )}
    </div>
  );
};

export default App;
