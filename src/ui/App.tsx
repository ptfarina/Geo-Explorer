import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { CatalogModel } from '../api/models';
import type { ChatTurn, Settings } from '../api/types';
import { parseDirectives, type MapConfig } from '../shared/directives';
import { formatMapContextSummary, type MapContext } from '../shared/mapContext';
import { bridge, BridgeError, connectChat, type MapCapture } from './bridge';
import ChatInput from './components/ChatInput';
import ChatMessage from './components/ChatMessage';
import MapDisplay from './components/MapDisplay';
import { MapIcon, SettingsIcon, TrashIcon, SearchIcon } from './components/Icons';
import { IMAGE_SYSTEM_INSTRUCTION, TEXT_SYSTEM_INSTRUCTION } from './prompts';
import { Attachment, ChatMessage as ChatMessageType } from './types';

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
  const [mapContext, setMapContext] = useState<MapContext | null>(null);
  const [mapCapture, setMapCapture] = useState<MapCapture | null>(null);
  const [capturingMap, setCapturingMap] = useState(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  const selectedModel = models.find((m) => m.id === settings?.model);
  const acceptedMimeTypes = selectedModel
    ? (selectedModel.modalities?.input ?? []).filter((m) => m.startsWith('image/'))
    : undefined;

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
      try {
        const live = await bridge.getMapContext();
        setMapContext(live.context);
      } catch {
        // aba ativa não é Google Maps
      }
    })();
    return bridge.onMapContextChanged((ctx) => setMapContext(ctx));
  }, [reloadModels]);

  const handleToggleWebSearch = async () => {
    const next = settings?.webSearch === false;
    setSettings((prev) => (prev ? { ...prev, webSearch: next } : prev));
    try {
      const res = await bridge.saveSettings({ webSearch: next });
      setSettings(res.settings);
    } catch (e) {
      setModelError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleModelChange = async (modelId: string) => {
    setSettings((prev) => (prev ? { ...prev, model: modelId } : prev));
    try {
      const res = await bridge.saveSettings({ model: modelId });
      setSettings(res.settings);
    } catch (e) {
      setModelError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCaptureMap = useCallback(async () => {
    // Chamado diretamente no clique do botão: garante o grant de <all_urls>/activeTab
    // exigido pelo Firefox para capturar a aba do Google Maps.
    await bridge.ensureCapturePermission();
    setCapturingMap(true);
    try {
      const res = await bridge.captureMap();
      setMapCapture(res.capture);
      setMapContext(res.capture.context);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setChatHistory((prev) => [...prev, {
        id: `maperr-${Date.now()}`,
        role: 'model',
        content: `Não foi possível capturar o mapa: ${message}`,
      }]);
    } finally {
      setCapturingMap(false);
    }
  }, []);

  const handleSendMessage = useCallback(async (description: string, attachment: Attachment | null) => {
    if (isLoading || (!description.trim() && !attachment)) return;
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
    const startNewConversation = attachment?.source === 'map' || !!attachment;

    if (attachment && !userPromptText) {
      userPromptText = attachment.source === 'map'
        ? 'Analise esta vista atual do Google Maps e identifique o local mostrado, citando as pistas visíveis.'
        : 'Onde é este lugar? Descreva a localização mostrada na imagem.';
    }

    if (attachment?.source === 'map' && attachment.context) {
      const summary = formatMapContextSummary(attachment.context);
      const contextLine = [
        '[Contexto ao vivo da aba do Google Maps]',
        summary ? `Vista: ${summary}` : '',
        `URL: ${attachment.context.url}`,
      ].filter(Boolean).join('\n');
      userPromptText = `${userPromptText}\n\n${contextLine}`;
    }

    let image: { mimeType: string; data: string } | undefined;
    let notice: string | undefined;

    if (attachment) {
      if (selectedModel && !selectedModel.vision) {
        notice = `O modelo ${selectedModel.name || selectedModel.id} não aceita imagens; a análise segue apenas o texto e o contexto do mapa. Selecione um modelo com 👁 para analisar a captura.`;
      } else if (acceptedMimeTypes && acceptedMimeTypes.length > 0 && !acceptedMimeTypes.includes(attachment.mimeType)) {
        // conversão de PNG para JPEG quando o modelo só aceita JPEG
        const canvas = document.createElement('canvas');
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Falha ao converter a captura'));
          el.src = attachment.preview;
        });
        canvas.width = img.width;
        canvas.height = img.height;
        canvas.getContext('2d')!.drawImage(img, 0, 0);
        const jpeg = canvas.toDataURL('image/jpeg', 0.88);
        image = { mimeType: 'image/jpeg', data: jpeg.split(',')[1] };
        attachment.preview = jpeg;
      } else {
        image = { mimeType: attachment.mimeType, data: attachment.data };
      }
    }

    const baseHistory = startNewConversation ? [] : chatHistory;
    const turns: ChatTurn[] = baseHistory
      .filter((m) => m.id !== 'init' && m.content !== '...' && !m.id.startsWith('err-') && !m.id.startsWith('imgerr-') && !m.id.startsWith('maperr-'))
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.content }));
    turns.push({ role: 'user', text: userPromptText, image });

    const userMessageId = `u-${timestamp}`;
    const modelMessageId = `m-${timestamp}`;
    setChatHistory([
      ...(startNewConversation ? [welcomeMessage] : baseHistory),
      { id: userMessageId, role: 'user', content: userPromptText, image: attachment?.preview, notice },
      { id: modelMessageId, role: 'model', content: '...', status: 'Conectando ao Opencode Go...' },
    ]);

    const system = image || startNewConversation ? IMAGE_SYSTEM_INSTRUCTION : TEXT_SYSTEM_INSTRUCTION;
    let accumulated = '';
    const port = connectChat();

    port.onClear(() => {
      accumulated = '';
      setChatHistory((prev) => prev.map((msg) =>
        msg.id === modelMessageId ? { ...msg, content: '...', status: 'Pesquisando na web...' } : msg,
      ));
    });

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

    port.onDone((meta) => {
      const parsed = parseDirectives(accumulated);
      const finalDisplay = parsed.displayText
        || (parsed.mapConfig?.type === 'search' ? `Local identificado: ${parsed.mapConfig.query}` : '')
        || (parsed.mapConfig?.type === 'directions' ? `Rota: ${parsed.mapConfig.origin} → ${parsed.mapConfig.destination}` : '')
        || (parsed.suggestions?.length ? 'Possíveis locais encontrados:' : '')
        || 'O modelo não retornou texto. Tente novamente ou escolha outro modelo.';
      if (!parsed.displayText) {
        console.warn('[Geo Explorer] resposta sem texto; bruto:', accumulated.slice(0, 500));
      }
      if (parsed.mapConfig) {
        setMapConfig(parsed.mapConfig);
        setShowMap(true);
      } else if (parsed.suggestions) {
        setMapConfig({ type: 'search', query: '__NO_RESULT__' });
        setShowMap(true);
      }
      setChatHistory((prev) => {
        const withModel = prev.map((msg) =>
          msg.id === modelMessageId
            ? {
                ...msg,
                content: finalDisplay,
                mapSuggestions: parsed.suggestions,
                annotations: parsed.annotations,
                sources: meta.sources,
              }
            : msg,
        );
        // Anotações desenhadas pelo modelo são aplicadas sobre a imagem analisada
        if (parsed.annotations && parsed.annotations.length > 0) {
          for (let i = withModel.length - 1; i >= 0; i--) {
            if (withModel[i].role === 'user' && withModel[i].image) {
              withModel[i] = { ...withModel[i], annotations: parsed.annotations };
              break;
            }
          }
        }
        return withModel;
      });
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
  }, [isLoading, settings, selectedModel, acceptedMimeTypes, chatHistory]);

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
                onClick={handleToggleWebSearch}
                className={`p-2 rounded-full hover:bg-gray-700 transition-colors ${settings?.webSearch !== false ? 'text-cyan-300' : 'text-gray-500'}`}
                aria-label="Alternar pesquisa web para acurácia"
                title={settings?.webSearch !== false ? 'Pesquisa web: ligada (verificação de fontes)' : 'Pesquisa web: desligada'}
              >
                <SearchIcon className="w-5 h-5" />
              </button>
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
          {mapContext && (
            <div className="text-[11px] text-cyan-200 bg-cyan-950/40 border border-cyan-700/40 rounded-md px-2 py-1 truncate" title={mapContext.url}>
              <span className="font-semibold">● Google Maps ao vivo:</span> {formatMapContextSummary(mapContext) || 'vista ativa'}
            </div>
          )}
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
          acceptedMimeTypes={acceptedMimeTypes}
          mapCapture={mapCapture}
          capturingMap={capturingMap}
          onCaptureMap={handleCaptureMap}
          onClearMapCapture={() => setMapCapture(null)}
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
