import React, { useState, useEffect } from 'react';
import { DEFAULT_BASE_URL, type CatalogModel } from '../api/models';
import type { Settings } from '../api/types';
import { bridge } from './bridge';

const Options: React.FC = () => {
  const [settings, setSettings] = useState<Settings>({
    apiKey: '',
    baseUrl: DEFAULT_BASE_URL,
    model: 'hy4-flash',
    maxTokens: 8192,
    webSearch: true,
    sessionId: '',
  });
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await bridge.getModels();
        setSettings(res.settings);
        setModels(res.models);
      } catch (e) {
        try {
          const s = await bridge.getSettings();
          setSettings(s.settings);
        } catch {}
        setStatus({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, []);

  const apply = async (patch: Partial<Settings>) => {
    const res = await bridge.saveSettings(patch);
    setSettings(res.settings);
    return res.settings;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      await apply({
        apiKey: settings.apiKey.trim(),
        baseUrl: settings.baseUrl.trim() || DEFAULT_BASE_URL,
        model: settings.model,
        maxTokens: Number(settings.maxTokens) || 8192,
        webSearch: settings.webSearch !== false,
      });
      const res = await bridge.getModels(true);
      setModels(res.models);
      setSettings(res.settings);
      setStatus({ kind: 'ok', text: 'Configurações salvas e catálogo de modelos atualizado.' });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await bridge.testConnection(
        {
          apiKey: settings.apiKey.trim(),
          baseUrl: settings.baseUrl.trim() || DEFAULT_BASE_URL,
          model: settings.model,
          maxTokens: 64,
        },
        settings.model,
      );
      setStatus({
        kind: 'ok',
        text: `Conexão OK com ${res.model} (${res.protocol}): "${res.text || 'sem texto'}"`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
          Geo Explorer — Configurações
        </h1>
        <p className="text-sm text-gray-400 mt-1">
          Extensão Firefox conectada a qualquer modelo de conversa do Opencode Go.
        </p>

        <form onSubmit={handleSave} className="mt-6 bg-gray-800 rounded-xl p-5 shadow-lg space-y-5 border border-gray-700/60">
          <div>
            <label htmlFor="apiKey" className="block text-sm font-semibold mb-1.5">
              Chave da API do Opencode Go
            </label>
            <div className="flex gap-2">
              <input
                id="apiKey"
                type={showKey ? 'text' : 'password'}
                value={settings.apiKey}
                onChange={(e) => setSettings({ ...settings, apiKey: e.target.value })}
                placeholder="oc_sk_..."
                className="flex-1 bg-gray-700/60 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="px-3 rounded-lg bg-gray-700 hover:bg-gray-600 text-xs"
              >
                {showKey ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1.5">
              Crie a chave em <a className="text-indigo-300 underline" href="https://opencode.ai/console" target="_blank" rel="noreferrer">opencode.ai/console</a> com uma assinatura Go / Go Plus ativa. A chave fica apenas no armazenamento local desta extensão.
            </p>
          </div>

          <div>
            <label htmlFor="baseUrl" className="block text-sm font-semibold mb-1.5">
              Base URL da API
            </label>
            <input
              id="baseUrl"
              type="url"
              value={settings.baseUrl}
              onChange={(e) => setSettings({ ...settings, baseUrl: e.target.value })}
              placeholder={DEFAULT_BASE_URL}
              className="w-full bg-gray-700/60 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-xs text-gray-400 mt-1.5">
              Padrão: <code>{DEFAULT_BASE_URL}</code>. Aceita também aliases como <code>https://opencode.ai/zen/go</code> ou um gateway compatível.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="model" className="block text-sm font-semibold mb-1.5">
                Modelo
              </label>
              <select
                id="model"
                value={settings.model}
                onChange={(e) => setSettings({ ...settings, model: e.target.value })}
                className="w-full bg-gray-700/60 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {models.length === 0 && <option value={settings.model}>{settings.model || 'Carregando...'}</option>}
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.id} · {m.protocol}{m.vision ? ' · 👁 visão' : ''}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-1.5">
                {models.length} modelos de conversa disponíveis no catálogo. 👁 = aceita imagens para análise forense.
              </p>
            </div>
            <div>
              <label htmlFor="maxTokens" className="block text-sm font-semibold mb-1.5">
                Máx. tokens
              </label>
              <input
                id="maxTokens"
                type="number"
                min={256}
                max={32768}
                step={256}
                value={settings.maxTokens}
                onChange={(e) => setSettings({ ...settings, maxTokens: Number(e.target.value) })}
                className="w-full bg-gray-700/60 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <label className="flex items-start gap-2 text-sm text-gray-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.webSearch !== false}
              onChange={(e) => setSettings({ ...settings, webSearch: e.target.checked })}
              className="mt-1 accent-cyan-500"
            />
            <span>
              Pesquisa web para acurácia
              <span className="block text-xs text-gray-400 mt-0.5">
                Permite que o modelo consulte Wikipedia, OpenStreetMap e DuckDuckGo antes de responder, cite fontes e corrija hipóteses inconsistentes.
              </span>
            </span>
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-semibold"
            >
              Salvar e atualizar modelos
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-sm"
            >
              Testar conexão
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await bridge.newSession();
                setSettings(res.settings);
                setStatus({ kind: 'ok', text: 'Nova sessão iniciada.' });
              }}
              className="px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-sm"
            >
              Nova sessão
            </button>
          </div>

          {status && (
            <div
              className={`text-sm rounded-lg px-3 py-2 border ${
                status.kind === 'ok'
                  ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-200'
                  : 'bg-red-950/40 border-red-700/50 text-red-200'
              }`}
            >
              {status.text}
            </div>
          )}
        </form>

        <div className="mt-5 text-xs text-gray-400 space-y-1">
          <p>Protocolos suportados automaticamente pelo catálogo: OpenAI Chat Completions, OpenAI Responses, Anthropic Messages e Google generateContent.</p>
          <p>Modelos sem visão continuam funcionando por texto; anexos de imagem são ignorados com aviso.</p>
        </div>
      </div>
    </div>
  );
};

export default Options;
