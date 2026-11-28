import type { Effort, ModelId, PermissionMode } from '@/types/agent';

/** Ponto de partida de um agente novo: tudo pode ser trocado nas etapas seguintes. */
export type AgentTemplate = {
  id: string;
  name: string;
  short: string;
  title: string;
  description: string;
  /** Personagem ("1" a "12"); vazio = o primeiro que ainda não está em uso. */
  avatar: string;
  mode: PermissionMode;
  model: ModelId;
  effort: Effort;
};

export const BLANK = 'branco';

export const TEMPLATES: AgentTemplate[] = [
  { id: BLANK, name: 'Em branco', short: 'Comece do zero, sem nada pronto.', title: '', description: '', avatar: '', mode: 'ask', model: 'sonnet', effort: 'high' },
  {
    id: 'dev',
    name: 'Desenvolvedor',
    short: 'Escreve, testa e corrige código.',
    title: 'Escreve e corrige código',
    description: 'Escreve código limpo, cria testes e explica as decisões em poucas linhas. Pergunta antes de mudar algo grande e nunca apaga arquivos sem avisar.',
    avatar: '1',
    mode: 'ask',
    model: 'sonnet',
    effort: 'high',
  },
  {
    id: 'pesq',
    name: 'Pesquisador',
    short: 'Busca, compara fontes e resume.',
    title: 'Pesquisa e resume com fontes',
    description: 'Pesquisa o tema, compara fontes e entrega um resumo com links. Separa o que é fato do que é suposição e diz quando não tem certeza.',
    avatar: '7',
    mode: 'readOnly',
    model: 'opus',
    effort: 'high',
  },
  {
    id: 'escr',
    name: 'Escritor',
    short: 'Rascunha e revisa textos.',
    title: 'Escreve e revisa textos',
    description: 'Escreve textos claros e diretos, no tom que você pedir. Revisa gramática e estilo e propõe cortes quando o texto está longo.',
    avatar: '10',
    mode: 'ask',
    model: 'sonnet',
    effort: 'medium',
  },
  {
    id: 'des',
    name: 'Designer',
    short: 'Cria e revisa telas e interfaces.',
    title: 'Cria e revisa interfaces',
    description: 'Propõe telas, revisa hierarquia, contraste e espaçamento e justifica cada escolha. Mostra alternativas antes de decidir.',
    avatar: '2',
    mode: 'plan',
    model: 'sonnet',
    effort: 'high',
  },
  {
    id: 'dados',
    name: 'Analista de dados',
    short: 'Lê planilhas e explica os números.',
    title: 'Analisa dados e planilhas',
    description: 'Lê tabelas e planilhas, calcula o que for preciso e explica os resultados em linguagem simples, com gráficos quando ajudar.',
    avatar: '9',
    mode: 'readOnly',
    model: 'opus',
    effort: 'high',
  },
  {
    id: 'rev',
    name: 'Revisor de código',
    short: 'Revisa pull requests com critério.',
    title: 'Revisa pull requests',
    description: 'Lê o diff inteiro, aponta bugs e riscos e separa o que bloqueia o merge do que é só sugestão. Não altera nenhum arquivo.',
    avatar: '4',
    mode: 'readOnly',
    model: 'sonnet',
    effort: 'high',
  },
  {
    id: 'ass',
    name: 'Assistente pessoal',
    short: 'Organiza o dia e lembra de tudo.',
    title: 'Organiza tarefas e rotina',
    description: 'Organiza tarefas, resume e-mails e monta a agenda do dia. Pede confirmação antes de enviar qualquer coisa por você.',
    avatar: '6',
    mode: 'ask',
    model: 'haiku',
    effort: 'low',
  },
];

/** A descrição vira a base das instruções do agente (o bloco [INSTRUÇÕES]). */
export function instructionsFrom(name: string, title: string, description: string): string | null {
  const t = title.trim();
  const d = description.trim();
  if (!t && !d) return null;
  return [`# ${name}`, t && `Papel: ${t}`, d].filter(Boolean).join('\n\n');
}
