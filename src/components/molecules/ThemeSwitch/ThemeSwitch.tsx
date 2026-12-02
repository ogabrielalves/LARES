import { Icon } from '@/components/atoms/Icon';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { useUiStore, type Theme } from '@/stores/uiStore';
import { useT } from '@/i18n';

/** Alternador claro/escuro usado nos cabeçalhos. */
export function ThemeSwitch() {
  const t = useT();
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  return (
    <SegmentedControl<Theme>
      label={t('theme.label')}
      value={theme}
      onChange={setTheme}
      options={[
        { value: 'light', label: t('theme.light'), icon: <Icon name="sun" size={15} /> },
        { value: 'dark', label: t('theme.dark'), icon: <Icon name="moon" size={15} /> },
      ]}
    />
  );
}
