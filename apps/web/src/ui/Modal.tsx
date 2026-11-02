import { SidePanel, type SidePanelProps } from './SidePanel';
import { cx } from './cx';

/** Modal centrado con el mismo control de foco, inert y cierre seguro del panel. */
export type ModalProps = Omit<SidePanelProps, 'side' | 'presentation'>;

export function Modal({ width = 760, className, ...props }: ModalProps) {
  return <SidePanel {...props} width={width} className={cx('ui-module-modal', className)} presentation="modal" />;
}
