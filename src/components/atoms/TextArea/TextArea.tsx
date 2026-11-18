import { forwardRef, type TextareaHTMLAttributes } from 'react';
import styles from './TextArea.module.css';

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string };

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, id, ...rest },
  ref,
) {
  return (
    <>
      <label htmlFor={id} className={styles.srOnly}>
        {label}
      </label>
      <textarea ref={ref} id={id} className={`${styles.area} selectable`} {...rest} />
    </>
  );
});
