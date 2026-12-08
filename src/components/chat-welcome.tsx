import { Brand } from "@/components/brand";

export function ChatWelcome() {
  return (
    <div className="kyorah-welcome" aria-label="Kyorah pronta para conversar">
      <Brand compact />
      <h1>O que vamos criar hoje?</h1>
      <p className="kyorah-welcome-copy">
        Pergunte, explore uma ideia ou continue seu trabalho.
      </p>
    </div>
  );
}
