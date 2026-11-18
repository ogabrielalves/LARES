import { Pill } from '@/components/atoms/Pill';
import type { AgentStatus } from '@/types/agent';
import { statusLabel } from '@/utils/labels';

type StatusPillProps = { status: AgentStatus; tool: string | null };

export function StatusPill({ status, tool }: StatusPillProps) {
  return (
    <span key={status} className="pop-in" style={{ display: 'inline-flex' }}>
      <Pill tone={status === 'error' ? 'danger' : 'agent'}>{statusLabel(status, tool)}</Pill>
    </span>
  );
}
