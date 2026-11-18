import { ProgressBar } from '@/components/atoms/ProgressBar';
import { useQuotaStore } from '@/stores/quotaStore';
import type { QuotaWindow } from '@/types/agent';
import { quotaColor, resetLabel, toPct } from '@/utils/usage';
import styles from './QuotaStrip.module.css';

function Item({ name, w }: { name: string; w: QuotaWindow | null }) {
  if (!w) {
    return (
      <div className={styles.item}>
        <span className={styles.name}>{name}</span>
        <ProgressBar value={0} color="transparent" label={name} width={160} bordered />
        <span className={styles.reset}>aparece após a primeira mensagem</span>
      </div>
    );
  }
  const pct = toPct(w.utilization);
  return (
    <div className={styles.item}>
      <span className={styles.name}>{name}</span>
      <ProgressBar value={pct} color={quotaColor(pct)} label={name} width={160} bordered />
      <span className={styles.pct}>{pct}%</span>
      <span className={styles.reset}>{resetLabel(w.resetsAt)}</span>
    </div>
  );
}

export function QuotaStrip() {
  const fiveHour = useQuotaStore((s) => s.fiveHour);
  const sevenDay = useQuotaStore((s) => s.sevenDay);
  return (
    <div className={styles.strip}>
      <span className={styles.title}>Uso da cota</span>
      <Item name="Diária" w={fiveHour} />
      <Item name="Semanal" w={sevenDay} />
    </div>
  );
}
