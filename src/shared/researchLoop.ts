import type { ChatTurn } from '../api/types';
import { extractWebSearches, stripWebSearches } from './directives';
import { researchWeb, type WebSource } from './webSearch';

export interface PortEvent {
  type: 'CLEAR' | 'DELTA' | 'STATUS';
  delta?: string;
  status?: string;
}

export interface ResearchLoopOptions {
  webSearch: boolean;
  initialMessages: ChatTurn[];
  sendModel: (messages: ChatTurn[], onDelta: (delta: string) => void) => Promise<void>;
  doResearch?: typeof researchWeb;
  emit: (event: PortEvent) => void;
}

/**
 * Executa até 3 rodadas: o modelo pode pedir WEB_SEARCH no máximo 2 vezes.
 * Rodadas de pesquisa são bufferizadas (sem DELTA) para não expor a diretiva;
 * se uma rodada intermediária responder sem pedir pesquisa, seu texto é liberado.
 */
export async function runResearchRounds(options: ResearchLoopOptions): Promise<{ sources: WebSource[] }> {
  const { webSearch, sendModel, emit, doResearch = researchWeb } = options;
  let messages = options.initialMessages;
  const sources: WebSource[] = [];
  const maxRounds = webSearch ? 3 : 1;

  for (let round = 0; round < maxRounds; round++) {
    if (round > 0) emit({ type: 'CLEAR' });
    const canResearch = webSearch && round < maxRounds - 1;
    let full = '';

    await sendModel(messages, (delta) => {
      full += delta;
      if (!canResearch) emit({ type: 'DELTA', delta });
    });

    const searches = canResearch ? extractWebSearches(full) : [];
    if (searches.length === 0) {
      if (canResearch && full) emit({ type: 'DELTA', delta: full });
      return { sources };
    }

    emit({ type: 'STATUS', status: `Pesquisando na web: ${searches[0]}...` });
    const research = await doResearch(searches);
    sources.push(...research.sources);
    messages = [
      ...messages,
      { role: 'assistant', text: stripWebSearches(full) },
      {
        role: 'user',
        text: `Resultados reais de pesquisa na web (cite como [1], [2], ...):\n${research.formatted}\n\n` +
          'Regras de acurácia: confirme ou corrija sua hipótese comparando as fontes com as pistas visuais; ' +
          'se houver contradição ou falta de confirmação, declare a incerteza e use SUGGESTIONS em vez de advinhar. ' +
          'Agora produza a resposta final com as citações, a diretiva de mapa adequada e ANNOTATIONS quando houver imagem.',
      },
    ];
  }

  return { sources };
}
