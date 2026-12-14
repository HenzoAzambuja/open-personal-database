import { X } from "lucide-react";

interface ErrorBannerProps {
  message: string | null;
  onDismiss: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  if (!message) return null;
  return (
    <div className="error-banner" role="alert">
      <span>{message}</span><button aria-label="Fechar mensagem" onClick={onDismiss}><X size={15} /></button>
    </div>
  );
}
