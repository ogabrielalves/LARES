import { Icon } from '@/components/atoms/Icon';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';
import { useUiStore, type Theme } from '@/stores/uiStore';

/** Alternador claro/escuro usado nos cabeçalhos. */
export function ThemeSwitch() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  return (
    <SegmentedControl<Theme>
      label="Tema"
      value={theme}
      onChange={setTheme}
      options={[
        { value: 'light', label: 'Claro', icon: <Icon name="sun" size={15} /> },
        { value: 'dark', label: 'Escuro', icon: <Icon name="moon" size={15} /> },
      ]}
    />
  );
}
