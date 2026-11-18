import { useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { CodeBlock } from '@/components/atoms/CodeBlock';
import { Markdown } from '@/components/molecules/Markdown';
import { useAgentActions } from '@/hooks/useAgentActions';
import type { PendingPermission } from '@/types/agent';
import { isShellTool, summarizeTool, toolName } from '@/utils/labels';
import styles from './PermissionPrompt.module.css';

type Question = { question: string; header?: string; options: { label: string; description?: string }[] };

function readQuestions(input: PendingPermission['input']): Question[] {
  const qs = input.questions;
  if (!Array.isArray(qs)) return [];
  return qs.filter((q): q is Question => !!q && typeof (q as Question).question === 'string' && Array.isArray((q as Question).options));
}

type PermissionPromptProps = { agentId: string; permission: PendingPermission; compact?: boolean };

/** Pedido do Claude: perguntas com opções, aprovação de plano ou permissão de ferramenta. */
export function PermissionPrompt({ agentId, permission, compact = false }: PermissionPromptProps) {
  const { respond } = useAgentActions();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { requestId, toolName: tool, input } = permission;

  if (tool === 'AskUserQuestion') {
    const questions = readQuestions(input);
    const pick = (q: string, label: string) => {
      const next = { ...answers, [q]: label };
      setAnswers(next);
      if (questions.every((x) => next[x.question])) {
        void respond(agentId, requestId, true, { updatedInput: { ...input, answers: next } });
      }
    };
    return (
      <div className={styles.wrap}>
        {questions.map((q) => (
          <div key={q.question} className={styles.question}>
            <p className={styles.q}>{q.question}</p>
            <div className={styles.options}>
              {q.options.map((o) => (
                <Button key={o.label} size="sm" title={o.description} onClick={() => pick(q.question, o.label)} className={answers[q.question] === o.label ? styles.picked : ''}>
                  {o.label}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tool === 'ExitPlanMode') {
    const plan = typeof input.plan === 'string' ? input.plan : '';
    return (
      <div className={styles.wrap}>
        <p className={styles.q}>O plano está pronto. Posso executar?</p>
        {plan && (
          <div className={compact ? styles.planCompact : styles.plan}>
            <Markdown text={plan} />
          </div>
        )}
        <div className={styles.options}>
          <Button variant="primary" size="sm" onClick={() => void respond(agentId, requestId, true)}>
            Aprovar plano
          </Button>
          <Button size="sm" onClick={() => void respond(agentId, requestId, false, { message: 'O usuário pediu ajustes no plano. Pergunte o que mudar.' })}>
            Pedir ajustes
          </Button>
        </div>
      </div>
    );
  }

  const summary = summarizeTool(tool, input);
  return (
    <div className={styles.wrap}>
      <p className={styles.q}>
        Posso usar <strong>{toolName(tool)}</strong>?
      </p>
      {summary && (isShellTool(tool) ? <CodeBlock code={summary} maxHeight={compact ? 80 : 160} /> : <code className={styles.path}>{summary}</code>)}
      <div className={styles.options}>
        <Button variant="primary" size="sm" onClick={() => void respond(agentId, requestId, true)}>
          Permitir
        </Button>
        <Button size="sm" onClick={() => void respond(agentId, requestId, false)}>
          Negar
        </Button>
      </div>
    </div>
  );
}
