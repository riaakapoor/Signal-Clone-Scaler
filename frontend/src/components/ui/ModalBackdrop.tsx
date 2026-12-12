import type { HTMLAttributes, PointerEvent } from "react";

type ModalBackdropProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "onClose"
> & {
  onClose: () => void;
};

export function ModalBackdrop({
  onClose,
  onPointerDown,
  ...props
}: ModalBackdropProps) {
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    onPointerDown?.(event);
    if (!event.defaultPrevented && event.target === event.currentTarget) {
      onClose();
    }
  };

  return <div {...props} onPointerDown={handlePointerDown} />;
}
